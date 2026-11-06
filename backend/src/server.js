const config = require('./config/env');
const db = require('./config/db');
const { createApp } = require('./app');
const { cleanupExpiredHolds } = require('./modules/bookings/booking.service');

const app = createApp();

let holdInterval;

const server = app.listen(config.PORT, async () => {
  console.log(`SeatSync API listening on http://localhost:${config.PORT} [${config.NODE_ENV}]`);

  const database = await db.testConnection();
  if (database.connected) {
    console.log(
      `Database: ${database.database} | btree_gist: ${database.btreeGist ? 'active' : 'missing'}`
    );
    // Run an immediate check and schedule recurring background hold cleanup
    cleanupExpiredHolds();
    holdInterval = setInterval(cleanupExpiredHolds, 30000);
  } else {
    console.warn(`Database unavailable: ${database.error}`);
  }
});

async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down.`);
  if (holdInterval) clearInterval(holdInterval);
  server.close(async () => {
    try {
      await db.close();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

module.exports = server;
