import app, { initializeDatabase } from './app.js';
const PORT = process.env.PORT || 5000;

await initializeDatabase();

app.listen(PORT, () => {
  console.log(`\n=================================================`);
  console.log(`🚀 Campus Scout Backend running on http://localhost:${PORT}`);
  console.log(`📡 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`🌤️ Weather API: http://localhost:${PORT}/api/weather`);
  console.log(`🚇 Transit API: http://localhost:${PORT}/api/transit/metro`);
  console.log(`🛡️ Scam Ledger: http://localhost:${PORT}/api/scams`);
  console.log(`🏠 Listings:    http://localhost:${PORT}/api/listings`);
  console.log(`=================================================\n`);
});
