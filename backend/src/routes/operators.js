import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { asyncHandler } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { badRequest } from '../utils/errors.js';
import { normalizeMalagasyPhone, detectOperator } from '../utils/phone.js';

const router = Router();

function serializeOperator(row) {
  return {
    code: row.code,
    name: row.name,
    serviceName: row.service_name,
    prefixes: row.prefixes,
    enabled: row.enabled,
    mode: row.mode,
  };
}

router.get('/', asyncHandler(async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM operators WHERE enabled = TRUE ORDER BY sort_order, code');
  res.json({ operators: rows.map(serializeOperator) });
}));

const detectSchema = z.object({ phone: z.string().min(1).max(60) });

router.post('/detect', asyncHandler(async (req, res) => {
  const body = parse(detectSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide (ex. 034 12 345 67)');
  const { rows } = await pool.query('SELECT * FROM operators WHERE enabled = TRUE');
  const operator = detectOperator(phone, rows);
  res.json({
    phone,
    localPhone: `0${phone.slice(4)}`,
    operator: operator ? serializeOperator(operator) : null,
    needsManualSelection: !operator,
    note: 'La détection par préfixe est indicative (portabilité) ; l’opérateur peut être corrigé manuellement.',
  });
}));

export default router;
