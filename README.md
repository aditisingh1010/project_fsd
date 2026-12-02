# Campus Scout — Student Connections (Bengaluru)

> **The zero-BS peer city guide for college students around Mysore Road, Pattanagere, and Kengeri.**

[![React](https://img.shields.io/badge/React-19-blue.svg)](https://react.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v3-38bdf8.svg)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Backend-Express.js-black.svg)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/Database-MongoDB%20Atlas-green.svg)](https://www.mongodb.com/atlas)
[![Leaflet](https://img.shields.io/badge/Map-Leaflet%20%2B%20OpenStreetMap-brightgreen.svg)](https://leafletjs.com/)

---

## 🌟 What is Campus Scout?

College students moving to areas like **Pattanagere**, **Kengeri**, and **RR Nagar** (near RV University, RVCE, PES University, and Global Village Tech Park) get hit with broker markups, hidden maintenance fees, and online deposit scams.

Campus Scout is a peer-driven guide built on **honesty**:
- **Stay**: Verified PGs and flats with direct owner contact (no broker fees).
- **Eat**: Pocket-friendly student meals and canteens.
- **Fix**: Chip-level laptop and phone hardware repair shops.
- **Scam Radar**: Live community ledger flagging QR-code booking scams and deposit deductions.
- **The Catch**: Every single place prominently displays the peer-flagged downside (curfews, slow Wi-Fi peak hours, water pressure).

---

## 🚀 Key Features

1. **Complete Modern UI & Dark Mode**:
   - Modern glassmorphic cards, responsive mobile drawer, and seamless Dark/Light mode toggle.
2. **Live Meteorological & Campus Weather Feed**:
   - Real-time weather at RV University coordinates via Open-Meteo with student commuter advisories.
3. **Interactive Campus Map & GPS Radar**:
   - Interactive Leaflet map with custom markers for PGs, food hubs, tech fix shops, and Metro stations.
   - "Near Me" GPS Geolocation button for proximity discovery.
4. **BMRCL Purple Line Journey Planner & Auto Fare Estimator**:
   - Search and swap origin/destination, inspect the ordered route diagram, compare token and smartcard fare estimates, and save journeys to an authenticated account.
   - Displays station-to-station segments and a clearly labeled distance-based duration estimate; the route is limited to stations currently recorded in the transit dataset and is not a live timetable.
   - Auto-rickshaw pooling cost-per-student calculator.
5. **Simulated Metro QR Tickets & Campus Scout Wallet**:
   - Authenticated students can pay with the internal demo wallet, view their tickets, and display a backend-signed QR code; simulated tickets expire after 24 hours.
   - Administrators can scan or manually enter QR contents to validate and redeem each ticket once.
   - These are demonstration tickets only; they are not issued by BMRCL and are not accepted at actual Namma Metro gates.
6. **Metro Live Status & Commuter Advisories**:
   - Shows administrator-submitted status and announcements separately from approved community reports, with station/category filters and periodic refresh.
   - Reports remain pending until moderated; approval does not mark a report verified.
   - No official real-time metro feed or verified first/last-train timetable is configured. The dashboard shows unavailable/unknown rather than inventing live data.
7. **The Signature "The Catch" Reviews**:
   - Every listing highlights honest student verdicts and downsides.
   - Interactive modal to submit peer reviews.
8. **Community Fraud & Scam Ledger**:
   - Active registry tracking OLX deposit fraud and phantom broker fees with an upvote verification system.
9. **Full-Stack Authentication & Bookmarks**:
   - Express + JWT auth with bcrypt password hashing and saved bookmarks.
10. **Metro Travel History & Analytics**:
   - Authenticated students can review wallet-paid ticket history, filter by purchase date and route, inspect spending/travel trends, and export the filtered history to CSV.
   - Actual spending comes from issued ticket records; journey counts and distance estimates include only tickets validated by Campus Scout's simulated verifier.
   - Token/smartcard comparisons reuse the Purple Line fare calculator. Savings are hypothetical, trip-pass comparisons remain unavailable without verified pricing, and distance is estimated from the recorded station data.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, React Router v7, Tailwind CSS, Lucide Icons, Leaflet.js
- **Backend**: Node.js, Express.js, JWT, bcryptjs, CORS
- **Database**: MongoDB Atlas (with resilient in-memory dual-mode fallback)
- **APIs**: Open-Meteo Meteorology API, BMRCL Purple Line transit engine
- **Deployment**: Vercel (React frontend and Express API)

---

## Deploy on Vercel

Import the repository into Vercel using the repository root. Vercel builds the React app with `npm run build`, serves the `dist` output, rewrites client-side routes to `index.html`, and routes `/api/*` requests through the Express function in `api/[...path].js`.

Configure these production environment variables in the Vercel project before deploying:

- `MONGODB_URI`: MongoDB Atlas connection string. Vercel deployments refuse in-memory storage because function instances do not share persistent process memory.
- `JWT_SECRET`: stable random secret of at least 32 bytes.
- `METRO_TICKET_SECRET`: separate stable random secret of at least 32 bytes.

The Vercel frontend uses the same-origin `/api` routes by default. Local development continues to use `http://localhost:5000`; other frontend hosts can set `VITE_API_BASE_URL` to their API origin.

---

## 💻 Quick Start (Local Run)

### 1. Start the Backend API (Port 5000)
```bash
npm run server
```
*Health check available at [http://localhost:5000/api/health](http://localhost:5000/api/health)*

### 2. Start the Frontend Client (Port 5173)
```bash
npm run dev
```
*Open [http://localhost:5173](http://localhost:5173) in your browser.*

### Metro configuration and tests

For persistent authentication, configure a stable server-side `JWT_SECRET` of at least 32 bytes. MongoDB-backed ticket issuance also needs a stable `METRO_TICKET_SECRET` of at least 32 bytes; keep it separate from the JWT secret and configure both in `server/.env` or the backend environment. Without configured secrets, the server uses process-only random keys; in-memory tickets, wallet balances, and authentication sessions are cleared when the backend restarts.

Metro Live does not currently connect to an official BMRCL service feed. An administrator may publish status or announcements, but those are explicitly labeled as administrator-submitted. First/last train times remain unavailable until Campus Scout has a verified timetable source.

Metro Travel Analytics is derived from existing MetroTicket purchase records and does not create duplicate journey records. Date filters and trend buckets use Asia/Kolkata. Ticket purchases are simulated Campus Scout wallet transactions; a simulated redemption does not prove travel through an actual Namma Metro gate. CSV exports and analytics are authenticated and scoped to the signed-in user. Trip-pass pricing is omitted until a verified fare rule is configured.

- `GET /api/tickets/analytics` returns filtered aggregates and paginated purchase history.
- `GET /api/tickets/analytics/export.csv` exports all matching ticket purchases for the signed-in user.

Run backend API and analytics tests from the backend directory:
```bash
cd server
npm test
```

Run the focused frontend analytics utility tests from the repository root:
```bash
npm run test:metro-analytics
```

---

## 📄 License & Credits

Built for the Full-Stack Web Development Course Project (CS3301). Guaranteed 100% broker-free editorial honesty.
