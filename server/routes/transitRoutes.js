import express from 'express';
import mongoose from 'mongoose';
import { getDbStatus, memoryStore } from '../db.js';
import SavedMetroRoute from '../models/SavedMetroRoute.js';
import { authMiddleware } from './authRoutes.js';

const router = express.Router();

// BMRCL Purple Line Stations around campus
const purpleLineStations = [
  { name: 'Challaghatta', distanceKm: 0, fromRVU: '2.5 km', travelMins: 5 },
  { name: 'Kengeri Bus Terminal', distanceKm: 1.5, fromRVU: '1.2 km', travelMins: 3 },
  { name: 'Kengeri', distanceKm: 2.7, fromRVU: '1.0 km', travelMins: 0 },
  { name: 'Pattanagere', distanceKm: 4.1, fromRVU: '450m (Closest to RVU)', travelMins: 2 },
  { name: 'Jnanabharathi (Bangalore University)', distanceKm: 5.6, fromRVU: '1.8 km', travelMins: 5 },
  { name: 'Rajarajeshwari Nagar', distanceKm: 6.8, fromRVU: '3.0 km', travelMins: 7 },
  { name: 'Nayandahalli', distanceKm: 8.2, fromRVU: '4.5 km', travelMins: 9 },
  { name: 'Mysuru Road', distanceKm: 9.5, fromRVU: '6.0 km', travelMins: 12 },
  { name: 'Nadaprabhu Kempegowda Stn (Majestic)', distanceKm: 16.5, fromRVU: '14 km', travelMins: 24 },
  { name: 'MG Road', distanceKm: 21.0, fromRVU: '18 km', travelMins: 32 }
];

// Fare Calculation: BMRCL fare slabs
const calculateMetroFare = (startStation, destStation) => {
  if (typeof startStation !== 'string' || typeof destStation !== 'string') return null;
  const startIndex = purpleLineStations.findIndex(s => s.name.toLowerCase() === startStation.trim().toLowerCase());
  const destIndex = purpleLineStations.findIndex(s => s.name.toLowerCase() === destStation.trim().toLowerCase());
  const start = purpleLineStations[startIndex];
  const dest = purpleLineStations[destIndex];

  if (startIndex < 0 || destIndex < 0 || startIndex === destIndex) {
    return null;
  }

  const dist = Math.abs(dest.distanceKm - start.distanceKm);
  const routeStations = startIndex < destIndex
    ? purpleLineStations.slice(startIndex, destIndex + 1)
    : purpleLineStations.slice(destIndex, startIndex + 1).reverse();
  let fare = 10;
  if (dist > 15) fare = 45;
  else if (dist > 10) fare = 35;
  else if (dist > 5) fare = 25;
  else if (dist > 2) fare = 18;
  else fare = 10;

  return {
    from: start.name,
    to: dest.name,
    stations: routeStations,
    stationCount: routeStations.length - 1,
    distanceKm: dist.toFixed(1),
    tokenFare: fare,
    smartCardFare: Math.round(fare * 0.95),
    estimatedTravelTime: `${Math.round(dist * 1.8 + 4)} mins`,
    durationNote: 'Distance-based estimate; not a live BMRCL timetable.'
  };
};

const serializeSavedRoute = (route) => ({
  id: route.id || route._id?.toString(),
  fromStation: route.fromStation,
  toStation: route.toStation,
  label: route.label || '',
  createdAt: route.createdAt
});

// Auto Fare Calculator (Bengaluru Traffic Police Tariff)
// Base fare: ₹30 for first 2 km, then ₹15 per additional km
const calculateAutoFare = (distanceKm, sharedPassCount = 1) => {
  const dist = Math.max(0.5, Number(distanceKm) || 1);
  let fare = 30;
  if (dist > 2) {
    fare += (dist - 2) * 15;
  }
  const perPerson = Math.ceil(fare / Math.max(1, Number(sharedPassCount)));

  return {
    distanceKm: dist,
    totalAutoFare: Math.round(fare),
    passengerCount: sharedPassCount,
    perPersonCost: perPerson,
    studentTip: sharedPassCount > 1 ? `Shared ride saves ₹${fare - perPerson} per person!` : 'Tip: Ask meter before boarding near campus gate'
  };
};

router.get('/metro', (req, res) => {
  const { from = 'Pattanagere', to = 'Nadaprabhu Kempegowda Stn (Majestic)' } = req.query;
  const fareResult = calculateMetroFare(from, to);

  if (!fareResult) {
    return res.status(400).json({ message: 'Choose two different valid Purple Line stations.' });
  }

  res.json({
    stations: purpleLineStations,
    lookup: {
      ...fareResult,
      dataNote: 'Station sequence is limited to the Purple Line stations currently recorded by Campus Scout.'
    }
  });
});

router.get('/saved-routes', authMiddleware, async (req, res) => {
  try {
    if (getDbStatus()) {
      const routes = await SavedMetroRoute.find({ userId: req.user.id })
        .sort({ createdAt: -1 })
        .lean();
      return res.json({ routes: routes.map(serializeSavedRoute), storageMode: 'mongodb' });
    }

    const routes = memoryStore.savedMetroRoutes
      .filter(route => route.userId === req.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ routes: routes.map(serializeSavedRoute), storageMode: 'memory' });
  } catch (error) {
    console.error('Saved metro routes fetch failed:', error);
    return res.status(500).json({ message: 'Unable to load saved journeys.' });
  }
});

router.post('/saved-routes', authMiddleware, async (req, res) => {
  const body = req.body || {};
  const from = typeof body.fromStation === 'string' ? body.fromStation.trim() : '';
  const to = typeof body.toStation === 'string' ? body.toStation.trim() : '';
  const route = calculateMetroFare(from, to);
  const label = typeof body.label === 'string' ? body.label.trim() : '';

  if (!route) {
    return res.status(400).json({ message: 'Choose two different valid Purple Line stations.' });
  }
  if (label.length > 60) {
    return res.status(400).json({ message: 'Journey names must be 60 characters or fewer.' });
  }

  try {
    if (getDbStatus()) {
      const saved = await SavedMetroRoute.create({
        userId: req.user.id,
        fromStation: route.from,
        toStation: route.to,
        label
      });
      return res.status(201).json({ ...serializeSavedRoute(saved), storageMode: 'mongodb' });
    }

    const alreadySaved = memoryStore.savedMetroRoutes.some(item =>
      item.userId === req.user.id
      && item.fromStation === route.from
      && item.toStation === route.to
    );
    if (alreadySaved) {
      return res.status(409).json({ message: 'This journey is already saved.' });
    }

    const saved = {
      id: `metro-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId: req.user.id,
      fromStation: route.from,
      toStation: route.to,
      label,
      createdAt: new Date()
    };
    memoryStore.savedMetroRoutes.push(saved);
    return res.status(201).json({ ...serializeSavedRoute(saved), storageMode: 'memory' });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This journey is already saved.' });
    }
    console.error('Saved metro route creation failed:', error);
    return res.status(500).json({ message: 'Unable to save this journey.' });
  }
});

router.delete('/saved-routes/:id', authMiddleware, async (req, res) => {
  try {
    if (getDbStatus()) {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Saved journey not found.' });
      }
      const deleted = await SavedMetroRoute.findOneAndDelete({
        _id: req.params.id,
        userId: req.user.id
      });
      if (!deleted) return res.status(404).json({ message: 'Saved journey not found.' });
      return res.json({ id: req.params.id });
    }

    const index = memoryStore.savedMetroRoutes.findIndex(route =>
      route.id === req.params.id && route.userId === req.user.id
    );
    if (index < 0) return res.status(404).json({ message: 'Saved journey not found.' });
    const [deleted] = memoryStore.savedMetroRoutes.splice(index, 1);
    return res.json({ id: deleted.id });
  } catch (error) {
    console.error('Saved metro route deletion failed:', error);
    return res.status(500).json({ message: 'Unable to remove this saved journey.' });
  }
});

router.get('/auto-fare', (req, res) => {
  const { distance = 2.5, shared = 3 } = req.query;
  const result = calculateAutoFare(distance, shared);
  res.json(result);
});

export default router;
