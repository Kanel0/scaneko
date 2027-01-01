import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../src/db.js';

const OPERATORS = [
  {
    code: 'orange',
    name: 'Orange',
    service_name: 'Orange Money',
    prefixes: ['32', '37'],
    mode: 'mock',
    ussd_template: '#144*1*{local_phone}*{amount}#',
    sort_order: 1,
  },
  {
    code: 'airtel',
    name: 'Airtel',
    service_name: 'Airtel Money',
    prefixes: ['33'],
    mode: 'mock',
    ussd_template: '*436*1*{local_phone}*{amount}#',
    sort_order: 2,
  },
  {
    code: 'telma',
    name: 'Telma',
    service_name: 'MVola',
    prefixes: ['34', '38'],
    mode: 'mock',
    ussd_template: '#111*1*{local_phone}*{amount}#',
    sort_order: 3,
  },
];

const FEE_TIERS = {
  orange: [
    [0, 10000, 200, 1.0],
    [10001, 100000, 500, 0.8],
    [100001, 500000, 1000, 0.5],
    [500001, 2000000, 2000, 0.3],
  ],
  airtel: [
    [0, 10000, 150, 1.2],
    [10001, 100000, 400, 1.0],
    [100001, 500000, 800, 0.6],
    [500001, 2000000, 1500, 0.35],
  ],
  telma: [
    [0, 10000, 100, 1.0],
    [10001, 100000, 300, 0.9],
    [100001, 500000, 700, 0.55],
    [500001, 2000000, 1200, 0.3],
  ],
};

const LIMITS = [
  ['client', 'transaction', 2000000],
  ['client', 'daily', 5000000],
  ['client', 'monthly', 20000000],
  ['agent', 'transaction', 5000000],
  ['agent', 'daily', 20000000],
  ['agent', 'monthly', 100000000],
  ['admin', 'transaction', 10000000],
  ['admin', 'daily', 50000000],
  ['admin', 'monthly', 500000000],
];

const DEMO_USERS = [
  { phone: '+261320000001', full_name: 'Admin ScanMoney', role: 'admin', pin: '123456' },
  { phone: '+261340000001', full_name: 'Client Démo', role: 'client', pin: '123456' },
  { phone: '+261330000001', full_name: 'Agent Démo', role: 'agent', pin: '123456' },
];

async function main() {
  await withTransaction(async (client) => {
    for (const op of OPERATORS) {
      await client.query(
        `INSERT INTO operators (code, name, service_name, prefixes, mode, ussd_template, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (code) DO UPDATE SET
           name = EXCLUDED.name,
           service_name = EXCLUDED.service_name,
           prefixes = EXCLUDED.prefixes,
           ussd_template = EXCLUDED.ussd_template,
           sort_order = EXCLUDED.sort_order`,
        [op.code, op.name, op.service_name, op.prefixes, op.mode, op.ussd_template, op.sort_order]
      );
      await client.query('DELETE FROM fee_tiers WHERE operator_code = $1', [op.code]);
      for (const [min, max, fixed, percent] of FEE_TIERS[op.code]) {
        await client.query(
          `INSERT INTO fee_tiers (operator_code, min_amount, max_amount, fixed_fee, percent)
           VALUES ($1, $2, $3, $4, $5)`,
          [op.code, min, max, fixed, percent]
        );
      }
    }

    for (const [role, scope, max] of LIMITS) {
      await client.query(
        `INSERT INTO limits (role, scope, max_amount) VALUES ($1, $2, $3)
         ON CONFLICT (role, scope) DO UPDATE SET max_amount = EXCLUDED.max_amount, updated_at = now()`,
        [role, scope, max]
      );
    }

    for (const u of DEMO_USERS) {
      const hash = await bcrypt.hash(u.pin, 10);
      await client.query(
        `INSERT INTO users (phone, full_name, role, status, pin_hash, phone_verified_at)
         VALUES ($1, $2, $3, 'active', $4, now())
         ON CONFLICT (phone) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           status = 'active',
           pin_hash = EXCLUDED.pin_hash,
           pin_attempts = 0,
           locked_until = NULL,
           updated_at = now()`,
        [u.phone, u.full_name, u.role, hash]
      );
    }
  });
  console.log('[seed] opérateurs, frais, plafonds et comptes de démonstration créés');
  console.log('[seed] admin  +261320000001 / PIN 123456');
  console.log('[seed] client +261340000001 / PIN 123456');
  console.log('[seed] agent  +261330000001 / PIN 123456');
}

main()
  .catch((err) => {
    console.error('[seed] échec:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
