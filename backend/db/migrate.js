import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const reset = process.argv.includes('--reset');

async function main() {
  if (reset) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refus de réinitialiser la base en production');
    }
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    console.log('[migrate] schéma public réinitialisé');
  }
  const sql = await readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('[migrate] schéma appliqué avec succès');
}

main()
  .catch((err) => {
    console.error('[migrate] échec:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
