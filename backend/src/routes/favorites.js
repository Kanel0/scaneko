import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { asyncHandler, authenticate } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { normalizeMalagasyPhone, detectOperator } from '../utils/phone.js';
import { isUuid } from '../utils/validation.js';
import { logAudit } from '../services/audit.js';

const router = Router();
router.use(authenticate);

function serializeFavorite(row) {
  return {
    id: row.id,
    label: row.label,
    phone: row.phone,
    operatorCode: row.operator_code,
    createdAt: row.created_at,
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM favorites WHERE user_id = $1 ORDER BY label ASC', [req.user.id]);
  res.json({ favorites: rows.map(serializeFavorite) });
}));

const createSchema = z.object({
  label: z.string().trim().min(1).max(80),
  phone: z.string().min(6).max(30),
  operatorCode: z.string().min(2).max(20).optional(),
});

router.post('/', asyncHandler(async (req, res) => {
  const body = parse(createSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide');
  const { rows: operators } = await pool.query('SELECT * FROM operators WHERE enabled = TRUE');
  let operatorCode = body.operatorCode || null;
  if (operatorCode) {
    if (!operators.some((o) => o.code === operatorCode)) throw badRequest('INVALID_OPERATOR', 'Opérateur inconnu');
  } else {
    const detected = detectOperator(phone, operators);
    operatorCode = detected ? detected.code : null;
  }
  const { rows } = await pool.query(
    `INSERT INTO favorites (user_id, label, phone, operator_code)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, phone) DO UPDATE SET label = EXCLUDED.label, operator_code = EXCLUDED.operator_code
     RETURNING *`,
    [req.user.id, body.label, phone, operatorCode]
  );
  await logAudit(pool, {
    actorId: req.user.id,
    action: 'favorite.upsert',
    entity: 'favorite',
    entityId: rows[0].id,
    details: { phone, label: body.label },
    ip: req.ip,
  });
  res.status(201).json({ favorite: serializeFavorite(rows[0]) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('FAVORITE_NOT_FOUND', 'Favori introuvable');
  const { rows } = await pool.query('SELECT * FROM favorites WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!rows[0]) throw notFound('FAVORITE_NOT_FOUND', 'Favori introuvable');
  await pool.query('DELETE FROM favorites WHERE id = $1', [req.params.id]);
  await logAudit(pool, {
    actorId: req.user.id,
    action: 'favorite.delete',
    entity: 'favorite',
    entityId: req.params.id,
    details: { phone: rows[0].phone },
    ip: req.ip,
  });
  res.status(204).end();
}));

export default router;
