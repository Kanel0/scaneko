import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { asyncHandler, authenticate } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const q = parse(z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query);
  const { rows } = await pool.query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [req.user.id, q.limit]
  );
  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      transactionId: r.transaction_id,
      channel: r.channel,
      title: r.title,
      body: r.body,
      status: r.status,
      createdAt: r.created_at,
    })),
  });
}));

export default router;
