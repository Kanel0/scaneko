import 'dotenv/config';
import app from './app.js';
import { pool } from './db.js';

const port = Number(process.env.PORT || 4000);

const server = app.listen(port, () => {
  console.log(`[scanmoney-api] à l'écoute sur http://localhost:${port}`);
  console.log(`[scanmoney-api] santé : http://localhost:${port}/health`);
});

async function shutdown(signal) {
  console.log(`[scanmoney-api] ${signal} reçu, arrêt en cours...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
