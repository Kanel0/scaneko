import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { asyncHandler } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { unauthorized, notFound, badRequest } from '../utils/errors.js';
import { transitionTransaction } from '../services/withdrawals.js';

const router = Router();

const webhookSchema = z.object({
  providerRef: z.string().min(2).max(120),
  status: z.enum(['success', 'failed', 'cancelled', 'processing']),
  failureCode: z.string().max(40).optional(),
  failureMessage: z.string().max(500).optional(),
  message: z.string().max(500).optional(),
});

/**
 * Callback des opérateurs (ou du simulateur) pour mettre à jour le statut d'une transaction.
 * Signature HMAC-SHA256 du corps brut dans l'en-tête X-Signature si OPERATOR_WEBHOOK_SECRET est défini.
 */
router.post('/operators/:code', asyncHandler(async (req, res) => {
  const secret = process.env.OPERATOR_WEBHOOK_SECRET;
  if (secret) {
    const signature = req.get('X-Signature') || '';
    const raw = req.rawBody || Buffer.from(JSON.stringify(req.body));
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw unauthorized('INVALID_SIGNATURE', 'Signature webhook invalide');
    }
  }
  const body = parse(webhookSchema, req.body);
  const code = req.params.code;
  if (!/^[a-z][a-z0-9_]{1,19}$/.test(code)) throw badRequest('INVALID_OPERATOR', 'Opérateur invalide');
  const { rows } = await pool.query(
    'SELECT id, operator_code, status FROM transactions WHERE provider_ref = $1 ORDER BY created_at DESC LIMIT 1',
    [body.providerRef]
  );
  if (!rows[0]) throw notFound('TRANSACTION_NOT_FOUND', 'Référence opérateur inconnue');
  if (rows[0].operator_code !== code) throw badRequest('OPERATOR_MISMATCH', 'Opérateur incohérent avec la transaction');

  const result = await transitionTransaction(rows[0].id, body.status, {
    failureCode: body.status === 'failed' ? body.failureCode || 'PROVIDER_REJECTED' : undefined,
    failureMessage: body.status === 'failed' ? body.failureMessage || 'Refusé par l’opérateur' : undefined,
    message: body.message || `Statut opérateur : ${body.status}`,
    source: `webhook:${code}`,
  });
  res.json({ ok: true, changed: result.changed, status: result.row.status, transactionId: result.row.id });
}));

export default router;
