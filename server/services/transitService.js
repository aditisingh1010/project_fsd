export const purpleLineStations = [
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

export function calculateMetroFare(startStation, destStation) {
  if (typeof startStation !== 'string' || typeof destStation !== 'string') return null;
  const startIndex = purpleLineStations.findIndex(s => s.name.toLowerCase() === startStation.trim().toLowerCase());
  const destIndex = purpleLineStations.findIndex(s => s.name.toLowerCase() === destStation.trim().toLowerCase());
  const start = purpleLineStations[startIndex];
  const dest = purpleLineStations[destIndex];

  if (startIndex < 0 || destIndex < 0 || startIndex === destIndex) return null;

  const dist = Math.abs(dest.distanceKm - start.distanceKm);
  const routeStations = startIndex < destIndex
    ? purpleLineStations.slice(startIndex, destIndex + 1)
    : purpleLineStations.slice(destIndex, startIndex + 1).reverse();
  let fare = 10;
  if (dist > 15) fare = 45;
  else if (dist > 10) fare = 35;
  else if (dist > 5) fare = 25;
  else if (dist > 2) fare = 18;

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
}
