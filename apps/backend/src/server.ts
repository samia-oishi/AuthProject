import { app } from '@/app';
import { env } from '@/config/env';
import { pool } from '@/data/db';

/**
 * The entry point: `npm run dev -w backend` runs this file.
 * It starts the HTTP server and shuts it down cleanly on Ctrl+C.
 */
const server = app.listen(env.PORT, (error) => {
  if (error) {
    // Most common reason: another program already uses the port (EADDRINUSE).
    console.error(`❌ Could not start the API on port ${env.PORT}:`, error.message);
    process.exit(1);
  }
  console.log(`✅ API listening on http://localhost:${env.PORT}/api`);
});

/** Ctrl+C sends SIGINT; Docker/hosting sends SIGTERM. Finish open requests, close the DB, exit. */
function shutdown(signal: string) {
  console.log(`\n${signal} received, shutting down…`);
  server.close(async () => {
    await pool.end(); // close every database connection
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
