import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { asyncHandler, authenticate, requireRole } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import { isUuid } from '../utils/validation.js';
import { normalizeMalagasyPhone } from '../utils/phone.js';
import { isValidPinFormat, isWeakPin } from '../utils/pin.js';
import { serializeTransaction, getTransactionWithEvents } from '../services/withdrawals.js';
import { logAudit } from '../services/audit.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

const dateString = z.string().refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Date invalide' });

function adminUser(row) {
  return {
    id: row.id,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    pinAttempts: row.pin_attempts,
    lockedUntil: row.locked_until,
    phoneVerifiedAt: row.phone_verified_at,
    biometricEnabled: row.biometric_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const [users, today, alerts, recentTx, recentAlerts] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'active')::int AS active FROM users`),
    pool.query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::bigint AS success_amount,
              COALESCE(SUM(fee) FILTER (WHERE status = 'success'), 0)::bigint AS success_fees,
              COUNT(*) FILTER (WHERE status IN ('pending', 'processing', 'ussd_pending'))::int AS pending,
              COUNT(*) FILTER (WHERE status = 'success')::int AS success_count,
              COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_count
       FROM transactions WHERE created_at >= date_trunc('day', now())`),
    pool.query(`SELECT COUNT(*)::int AS count FROM fraud_alerts WHERE status = 'open'`),
    pool.query(
      `SELECT t.*, u.full_name, u.role FROM transactions t JOIN users u ON u.id = t.user_id
       ORDER BY t.created_at DESC LIMIT 10`),
    pool.query(
      `SELECT fa.*, u.phone AS user_phone, t.reference AS transaction_reference
       FROM fraud_alerts fa LEFT JOIN users u ON u.id = fa.user_id
       LEFT JOIN transactions t ON t.id = fa.transaction_id
       WHERE fa.status = 'open' ORDER BY fa.created_at DESC LIMIT 5`),
  ]);
  const t = today.rows[0];
  res.json({
    stats: {
      usersTotal: users.rows[0].total,
      usersActive: users.rows[0].active,
      transactionsToday: t.count,
      successCountToday: t.success_count,
      failedCountToday: t.failed_count,
      successAmountToday: Number(t.success_amount),
      feesToday: Number(t.success_fees),
      pendingToday: t.pending,
      openAlerts: alerts.rows[0].count,
    },
    recentTransactions: recentTx.rows.map((r) => ({ ...serializeTransaction(r), userFullName: r.full_name, userRole: r.role })),
    recentAlerts: recentAlerts.rows.map(serializeAlert),
  });
}));

function serializeAlert(row) {
  return {
    id: row.id,
    userId: row.user_id,
    transactionId: row.transaction_id,
    alertType: row.alert_type,
    severity: row.severity,
    details: row.details,
    status: row.status,
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    userPhone: row.user_phone || null,
    userFullName: row.user_full_name || null,
    transactionReference: row.transaction_reference || null,
  };
}

// ---------- Utilisateurs ----------
router.get('/users', asyncHandler(async (req, res) => {
  const q = parse(z.object({
    search: z.string().trim().max(80).optional(),
    role: z.enum(['client', 'agent', 'admin']).optional(),
    status: z.enum(['pending', 'active', 'suspended']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }), req.query);
  const where = ['TRUE'];
  const params = [];
  if (q.search) {
    params.push(`%${q.search}%`);
    where.push(`(phone ILIKE $${params.length} OR full_name ILIKE $${params.length})`);
  }
  if (q.role) {
    params.push(q.role);
    where.push(`role = $${params.length}`);
  }
  if (q.status) {
    params.push(q.status);
    where.push(`status = $${params.length}`);
  }
  const whereSql = where.join(' AND ');
  const total = await pool.query(`SELECT COUNT(*)::int AS count FROM users WHERE ${whereSql}`, params);
  const { rows } = await pool.query(
    `SELECT id, phone, full_name, role, status, pin_attempts, locked_until, phone_verified_at,
            biometric_enabled, created_at, updated_at
     FROM users WHERE ${whereSql} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.limit, (q.page - 1) * q.limit]
  );
  res.json({ items: rows.map(adminUser), total: total.rows[0].count, page: q.page, limit: q.limit });
}));

router.post('/users', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    phone: z.string().min(6).max(30),
    fullName: z.string().trim().min(2).max(120),
    role: z.enum(['client', 'agent', 'admin']).default('agent'),
    pin: z.string(),
  }), req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide');
  if (!isValidPinFormat(body.pin)) throw badRequest('INVALID_PIN_FORMAT', 'Le PIN doit contenir 4 ou 6 chiffres');
  if (isWeakPin(body.pin)) throw badRequest('WEAK_PIN', 'PIN trop simple');
  const hash = await bcrypt.hash(body.pin, 10);
  const { rows } = await pool.query(
    `INSERT INTO users (phone, full_name, role, status, pin_hash, phone_verified_at)
     VALUES ($1, $2, $3, 'active', $4, now()) RETURNING *`,
    [phone, body.fullName, body.role, hash]
  );
  await logAudit(pool, {
    actorId: req.user.id, action: 'admin.user_created', entity: 'user', entityId: rows[0].id,
    details: { phone, role: body.role }, ip: req.ip,
  });
  res.status(201).json({ user: adminUser(rows[0]) });
}));

router.patch('/users/:id', asyncHandler(async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('USER_NOT_FOUND', 'Utilisateur introuvable');
  const body = parse(z.object({
    role: z.enum(['client', 'agent', 'admin']).optional(),
    status: z.enum(['pending', 'active', 'suspended']).optional(),
    unlock: z.boolean().optional(),
    fullName: z.string().trim().min(2).max(120).optional(),
  }), req.body);
  if (req.params.id === req.user.id && ((body.role && body.role !== 'admin') || (body.status && body.status !== 'active'))) {
    throw forbidden('SELF_DEMOTION_FORBIDDEN', 'Vous ne pouvez pas modifier votre propre rôle ou statut');
  }
  const { rows: existing } = await pool.query('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (!existing[0]) throw notFound('USER_NOT_FOUND', 'Utilisateur introuvable');
  const { rows } = await pool.query(
    `UPDATE users SET
       role = COALESCE($2, role),
       status = COALESCE($3, status),
       full_name = COALESCE($4, full_name),
       pin_attempts = CASE WHEN $5 THEN 0 ELSE pin_attempts END,
       locked_until = CASE WHEN $5 THEN NULL ELSE locked_until END,
       phone_verified_at = CASE WHEN $3 = 'active' THEN COALESCE(phone_verified_at, now()) ELSE phone_verified_at END,
       updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.params.id, body.role ?? null, body.status ?? null, body.fullName ?? null, Boolean(body.unlock)]
  );
  await logAudit(pool, {
    actorId: req.user.id, action: 'admin.user_updated', entity: 'user', entityId: req.params.id,
    details: { before: { role: existing[0].role, status: existing[0].status }, changes: body }, ip: req.ip,
  });
  res.json({ user: adminUser(rows[0]) });
}));

// ---------- Plafonds ----------
router.get('/limits', asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(`SELECT role, scope, max_amount, updated_at FROM limits ORDER BY role, scope`);
  res.json({ limits: rows.map((r) => ({ role: r.role, scope: r.scope, maxAmount: Number(r.max_amount), updatedAt: r.updated_at })) });
}));

router.put('/limits', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    role: z.enum(['client', 'agent', 'admin']),
    scope: z.enum(['transaction', 'daily', 'monthly']),
    maxAmount: z.number().int().positive(),
  }), req.body);
  const { rows } = await pool.query(
    `INSERT INTO limits (role, scope, max_amount) VALUES ($1, $2, $3)
     ON CONFLICT (role, scope) DO UPDATE SET max_amount = EXCLUDED.max_amount, updated_at = now()
     RETURNING *`,
    [body.role, body.scope, body.maxAmount]
  );
  await logAudit(pool, {
    actorId: req.user.id, action: 'admin.limit_updated', entity: 'limit', entityId: `${body.role}:${body.scope}`,
    details: body, ip: req.ip,
  });
  res.json({ limit: { role: rows[0].role, scope: rows[0].scope, maxAmount: Number(rows[0].max_amount), updatedAt: rows[0].updated_at } });
}));

// ---------- Opérateurs et frais ----------
async function operatorsWithTiers() {
  const operators = (await pool.query('SELECT * FROM operators ORDER BY sort_order, code')).rows;
  const tiers = (await pool.query('SELECT * FROM fee_tiers ORDER BY operator_code, min_amount')).rows;
  return operators.map((o) => ({
    code: o.code,
    name: o.name,
    serviceName: o.service_name,
    prefixes: o.prefixes,
    enabled: o.enabled,
    mode: o.mode,
    ussdTemplate: o.ussd_template,
    updatedAt: o.updated_at,
    tiers: tiers.filter((t) => t.operator_code === o.code).map((t) => ({
      id: Number(t.id),
      minAmount: Number(t.min_amount),
      maxAmount: Number(t.max_amount),
      fixedFee: Number(t.fixed_fee),
      percent: Number(t.percent),
    })),
  }));
}

router.get('/operators', asyncHandler(async (_req, res) => {
  res.json({ operators: await operatorsWithTiers() });
}));

router.patch('/operators/:code', asyncHandler(async (req, res) => {
  const code = req.params.code;
  const body = parse(z.object({
    name: z.string().trim().min(2).max(80).optional(),
    serviceName: z.string().trim().min(2).max(80).optional(),
    prefixes: z.array(z.string().regex(/^\d{2}$/)).min(1).optional(),
    enabled: z.boolean().optional(),
    mode: z.enum(['mock', 'ussd', 'api']).optional(),
    ussdTemplate: z.string().trim().min(3).max(200).optional(),
  }), req.body);
  const { rows: existing } = await pool.query('SELECT * FROM operators WHERE code = $1', [code]);
  if (!existing[0]) throw notFound('OPERATOR_NOT_FOUND', 'Opérateur introuvable');
  await pool.query(
    `UPDATE operators SET
       name = COALESCE($2, name),
       service_name = COALESCE($3, service_name),
       prefixes = COALESCE($4, prefixes),
       enabled = COALESCE($5, enabled),
       mode = COALESCE($6, mode),
       ussd_template = COALESCE($7, ussd_template),
       updated_at = now()
     WHERE code = $1`,
    [code, body.name ?? null, body.serviceName ?? null, body.prefixes ?? null,
      body.enabled ?? null, body.mode ?? null, body.ussdTemplate ?? null]
  );
  await logAudit(pool, {
    actorId: req.user.id, action: 'admin.operator_updated', entity: 'operator', entityId: code,
    details: { before: { prefixes: existing[0].prefixes, mode: existing[0].mode, enabled: existing[0].enabled }, changes: body },
    ip: req.ip,
  });
  const operators = await operatorsWithTiers();
  res.json({ operator: operators.find((o) => o.code === code) });
}));

router.put('/fees/:code', asyncHandler(async (req, res) => {
  const code = req.params.code;
  const body = parse(z.object({
    tiers: z.array(z.object({
      minAmount: z.number().int().nonnegative(),
      maxAmount: z.number().int().positive(),
      fixedFee: z.number().int().nonnegative(),
      percent: z.number().min(0).max(100),
    })).min(1),
  }), req.body);
  const sorted = [...body.tiers].sort((a, b) => a.minAmount - b.minAmount);
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].maxAmount < sorted[i].minAmount) throw badRequest('INVALID_TIER', 'maxAmount doit être >= minAmount');
    if (i > 0 && sorted[i].minAmount <= sorted[i - 1].maxAmount) {
      throw badRequest('OVERLAPPING_TIERS', 'Les tranches de frais ne doivent pas se chevaucher');
    }
  }
  const { rows: existing } = await pool.query('SELECT * FROM operators WHERE code = $1', [code]);
  if (!existing[0]) throw notFound('OPERATOR_NOT_FOUND', 'Opérateur introuvable');
  await withTransaction(async (client) => {
    await client.query('DELETE FROM fee_tiers WHERE operator_code = $1', [code]);
    for (const t of sorted) {
      await client.query(
        `INSERT INTO fee_tiers (operator_code, min_amount, max_amount, fixed_fee, percent)
         VALUES ($1, $2, $3, $4, $5)`,
        [code, t.minAmount, t.maxAmount, t.fixedFee, t.percent]
      );
    }
    await logAudit(client, {
      actorId: req.user.id, action: 'admin.fees_updated', entity: 'fee_tiers', entityId: code,
      details: { tiers: sorted }, ip: req.ip,
    });
  });
  const operators = await operatorsWithTiers();
  res.json({ operator: operators.find((o) => o.code === code) });
}));

// ---------- Transactions ----------
router.get('/transactions', asyncHandler(async (req, res) => {
  const q = parse(z.object({
    status: z.enum(['pending', 'processing', 'success', 'failed', 'cancelled', 'ussd_pending']).optional(),
    operatorCode: z.string().min(2).max(20).optional(),
    search: z.string().trim().max(100).optional(),
    dateFrom: dateString.optional(),
    dateTo: dateString.optional(),
    minAmount: z.coerce.number().int().nonnegative().optional(),
    maxAmount: z.coerce.number().int().nonnegative().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }), req.query);
  const where = ['TRUE'];
  const params = [];
  const add = (clause, value) => { params.push(value); where.push(clause.replace('?', `$${params.length}`)); };
  if (q.status) add('t.status = ?', q.status);
  if (q.operatorCode) add('t.operator_code = ?', q.operatorCode);
  if (q.search) {
    params.push(`%${q.search}%`);
    const p = `$${params.length}`;
    where.push(`(t.reference ILIKE ${p} OR t.client_phone ILIKE ${p} OR u.phone ILIKE ${p} OR u.full_name ILIKE ${p})`);
  }
  if (q.dateFrom) add('t.created_at >= ?', new Date(q.dateFrom).toISOString());
  if (q.dateTo) add('t.created_at <= ?', new Date(q.dateTo).toISOString());
  if (q.minAmount !== undefined) add('t.amount >= ?', q.minAmount);
  if (q.maxAmount !== undefined) add('t.amount <= ?', q.maxAmount);
  const whereSql = where.join(' AND ');
  const total = await pool.query(
    `SELECT COUNT(*)::int AS count FROM transactions t JOIN users u ON u.id = t.user_id WHERE ${whereSql}`, params);
  const { rows } = await pool.query(
    `SELECT t.*, u.full_name, u.role, u.phone AS user_phone FROM transactions t
     JOIN users u ON u.id = t.user_id WHERE ${whereSql}
     ORDER BY t.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.limit, (q.page - 1) * q.limit]
  );
  res.json({
    items: rows.map((r) => ({
      ...serializeTransaction(r),
      userFullName: r.full_name,
      userRole: r.role,
      userPhone: r.user_phone,
    })),
    total: total.rows[0].count,
    page: q.page,
    limit: q.limit,
  });
}));

router.get('/transactions/:id', asyncHandler(async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('TRANSACTION_NOT_FOUND', 'Transaction introuvable');
  const { row, events } = await getTransactionWithEvents(pool, req.params.id);
  const user = await pool.query('SELECT id, phone, full_name, role, status FROM users WHERE id = $1', [row.user_id]);
  const alerts = await pool.query('SELECT * FROM fraud_alerts WHERE transaction_id = $1 ORDER BY created_at DESC', [row.id]);
  const operator = await pool.query('SELECT code, name, service_name FROM operators WHERE code = $1', [row.operator_code]);
  res.json({
    transaction: serializeTransaction(row, events),
    user: user.rows[0] || null,
    operator: operator.rows[0] || null,
    fraudAlerts: alerts.rows.map(serializeAlert),
  });
}));

// ---------- Alertes de fraude ----------
router.get('/fraud-alerts', asyncHandler(async (req, res) => {
  const q = parse(z.object({
    status: z.enum(['open', 'resolved', 'dismissed']).optional(),
    severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }), req.query);
  const where = ['TRUE'];
  const params = [];
  if (q.status) { params.push(q.status); where.push(`fa.status = $${params.length}`); }
  if (q.severity) { params.push(q.severity); where.push(`fa.severity = $${params.length}`); }
  const whereSql = where.join(' AND ');
  const total = await pool.query(`SELECT COUNT(*)::int AS count FROM fraud_alerts fa WHERE ${whereSql}`, params);
  const { rows } = await pool.query(
    `SELECT fa.*, u.phone AS user_phone, u.full_name AS user_full_name, t.reference AS transaction_reference
     FROM fraud_alerts fa LEFT JOIN users u ON u.id = fa.user_id LEFT JOIN transactions t ON t.id = fa.transaction_id
     WHERE ${whereSql} ORDER BY fa.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.limit, (q.page - 1) * q.limit]
  );
  res.json({ items: rows.map(serializeAlert), total: total.rows[0].count, page: q.page, limit: q.limit });
}));

router.patch('/fraud-alerts/:id', asyncHandler(async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('ALERT_NOT_FOUND', 'Alerte introuvable');
  const body = parse(z.object({ status: z.enum(['resolved', 'dismissed', 'open']) }), req.body);
  const { rows } = await pool.query(
    `UPDATE fraud_alerts SET status = $2,
       resolved_by = CASE WHEN $2 = 'open' THEN NULL ELSE $3 END,
       resolved_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END
     WHERE id = $1 RETURNING *`,
    [req.params.id, body.status, req.user.id]
  );
  if (!rows[0]) throw notFound('ALERT_NOT_FOUND', 'Alerte introuvable');
  await logAudit(pool, {
    actorId: req.user.id, action: 'admin.fraud_alert_updated', entity: 'fraud_alert', entityId: req.params.id,
    details: body, ip: req.ip,
  });
  res.json({ alert: serializeAlert(rows[0]) });
}));

// ---------- Journal d'audit (lecture seule) ----------
router.get('/audit', asyncHandler(async (req, res) => {
  const q = parse(z.object({
    action: z.string().trim().max(80).optional(),
    entity: z.string().trim().max(60).optional(),
    actorId: z.string().uuid().optional(),
    from: dateString.optional(),
    to: dateString.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  }), req.query);
  const where = ['TRUE'];
  const params = [];
  if (q.action) { params.push(`%${q.action}%`); where.push(`a.action ILIKE $${params.length}`); }
  if (q.entity) { params.push(q.entity); where.push(`a.entity = $${params.length}`); }
  if (q.actorId) { params.push(q.actorId); where.push(`a.actor_id = $${params.length}`); }
  if (q.from) { params.push(new Date(q.from).toISOString()); where.push(`a.created_at >= $${params.length}`); }
  if (q.to) { params.push(new Date(q.to).toISOString()); where.push(`a.created_at <= $${params.length}`); }
  const whereSql = where.join(' AND ');
  const total = await pool.query(`SELECT COUNT(*)::int AS count FROM audit_logs a WHERE ${whereSql}`, params);
  const { rows } = await pool.query(
    `SELECT a.*, u.phone AS actor_phone, u.full_name AS actor_name FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id WHERE ${whereSql}
     ORDER BY a.created_at DESC, a.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.limit, (q.page - 1) * q.limit]
  );
  res.json({
    items: rows.map((r) => ({
      id: Number(r.id),
      actorId: r.actor_id,
      actorName: r.actor_name,
      actorPhone: r.actor_phone,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      details: r.details,
      ip: r.ip,
      createdAt: r.created_at,
    })),
    total: total.rows[0].count,
    page: q.page,
    limit: q.limit,
    immutable: true,
  });
}));

// ---------- Rapprochement comptable ----------
function parseCsvRows(csv) {
  const lines = String(csv).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  let start = 0;
  const firstCols = lines[0].split(sep).map((c) => c.trim().toLowerCase());
  if (firstCols.includes('provider_ref') || firstCols.includes('reference') || firstCols.includes('ref')) start = 1;
  const rows = [];
  for (let i = start; i < lines.length; i += 1) {
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;
    rows.push({
      providerRef: cols[0],
      clientPhone: cols[1] || null,
      amount: Number(cols[2]),
      fee: cols[3] !== undefined && cols[3] !== '' ? Number(cols[3]) : 0,
      status: cols[4] || 'success',
      settledAt: cols[5] || null,
    });
  }
  return rows;
}

router.post('/reconciliation/import', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    statementRef: z.string().trim().min(1).max(120),
    operatorCode: z.string().min(2).max(20),
    csv: z.string().optional(),
    rows: z.array(z.object({
      providerRef: z.string().min(2).max(120),
      clientPhone: z.string().max(30).optional().nullable(),
      amount: z.number().int().nonnegative(),
      fee: z.number().int().nonnegative().optional(),
      status: z.string().max(20).optional(),
      settledAt: z.string().optional().nullable(),
    })).optional(),
  }).refine((d) => d.csv || d.rows, { message: 'Fournir csv ou rows' }), req.body);
  const { rows: ops } = await pool.query('SELECT code FROM operators WHERE code = $1', [body.operatorCode]);
  if (!ops[0]) throw badRequest('INVALID_OPERATOR', 'Opérateur inconnu');
  const inputRows = body.rows || parseCsvRows(body.csv);
  if (inputRows.length === 0) throw badRequest('EMPTY_STATEMENT', 'Aucune ligne à importer');
  let imported = 0;
  let skipped = 0;
  await withTransaction(async (client) => {
    for (const r of inputRows) {
      if (!r.providerRef || !Number.isFinite(r.amount)) { skipped += 1; continue; }
      const phone = r.clientPhone ? normalizeMalagasyPhone(r.clientPhone) || r.clientPhone : null;
      const settledAt = r.settledAt && !Number.isNaN(Date.parse(r.settledAt)) ? new Date(r.settledAt).toISOString() : null;
      const result = await client.query(
        `INSERT INTO provider_settlements
           (operator_code, provider_ref, client_phone, amount, fee, status, settled_at, statement_ref, raw)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         ON CONFLICT (operator_code, provider_ref, statement_ref) DO NOTHING RETURNING id`,
        [body.operatorCode, r.providerRef, phone, r.amount, r.fee || 0, r.status || 'success',
          settledAt, body.statementRef, JSON.stringify(r)]
      );
      if (result.rows[0]) imported += 1; else skipped += 1;
    }
    await logAudit(client, {
      actorId: req.user.id, action: 'admin.reconciliation_import', entity: 'provider_settlement',
      entityId: body.statementRef,
      details: { operatorCode: body.operatorCode, rows: inputRows.length, imported, skipped },
      ip: req.ip,
    });
  });
  res.status(201).json({ statementRef: body.statementRef, operatorCode: body.operatorCode, rows: inputRows.length, imported, skipped });
}));

router.get('/reconciliation/report', asyncHandler(async (req, res) => {
  const q = parse(z.object({
    statementRef: z.string().trim().max(120).optional(),
    operatorCode: z.string().min(2).max(20).optional(),
    from: dateString.optional(),
    to: dateString.optional(),
  }), req.query);
  const since = q.from ? new Date(q.from).toISOString() : new Date(Date.now() - 30 * 86400_000).toISOString();
  const until = q.to ? new Date(q.to).toISOString() : new Date().toISOString();

  const sWhere = ['TRUE'];
  const sParams = [];
  if (q.statementRef) { sParams.push(q.statementRef); sWhere.push(`statement_ref = $${sParams.length}`); }
  if (q.operatorCode) { sParams.push(q.operatorCode); sWhere.push(`operator_code = $${sParams.length}`); }
  if (q.from) { sParams.push(since); sWhere.push(`COALESCE(settled_at, imported_at) >= $${sParams.length}`); }
  if (q.to) { sParams.push(until); sWhere.push(`COALESCE(settled_at, imported_at) <= $${sParams.length}`); }
  const settlements = (await pool.query(
    `SELECT * FROM provider_settlements WHERE ${sWhere.join(' AND ')} ORDER BY id LIMIT 5000`, sParams
  )).rows;

  const refs = [...new Set(settlements.map((s) => s.provider_ref))];
  const tParams = [refs, since, until];
  const tWhere = [`provider_ref IS NOT NULL`, `(provider_ref = ANY($1::text[]) OR (status = 'success' AND completed_at >= $2 AND completed_at <= $3))`];
  if (q.operatorCode) { tParams.push(q.operatorCode); tWhere.push(`operator_code = $${tParams.length}`); }
  const txRows = (await pool.query(
    `SELECT * FROM transactions WHERE ${tWhere.join(' AND ')} ORDER BY created_at LIMIT 5000`, tParams
  )).rows;

  const txByRef = new Map(txRows.map((t) => [t.provider_ref, t]));
  const settlementRefs = new Set(refs);
  const discrepancies = [];
  let matched = 0;
  for (const s of settlements) {
    const tx = txByRef.get(s.provider_ref);
    if (!tx) {
      discrepancies.push({
        type: 'missing_in_app', operatorCode: s.operator_code, providerRef: s.provider_ref,
        settlementAmount: Number(s.amount), settlementStatus: s.status, transactionReference: null,
      });
    } else if (Number(tx.amount) !== Number(s.amount)) {
      discrepancies.push({
        type: 'amount_mismatch', operatorCode: s.operator_code, providerRef: s.provider_ref,
        settlementAmount: Number(s.amount), appAmount: Number(tx.amount), transactionReference: tx.reference,
      });
    } else if (tx.status !== 'success' || s.status !== 'success') {
      discrepancies.push({
        type: 'status_mismatch', operatorCode: s.operator_code, providerRef: s.provider_ref,
        settlementStatus: s.status, appStatus: tx.status, transactionReference: tx.reference,
      });
    } else {
      matched += 1;
    }
  }
  for (const tx of txRows) {
    if (tx.status === 'success' && !settlementRefs.has(tx.provider_ref)) {
      discrepancies.push({
        type: 'missing_in_provider', operatorCode: tx.operator_code, providerRef: tx.provider_ref,
        appAmount: Number(tx.amount), transactionReference: tx.reference, completedAt: tx.completed_at,
      });
    }
  }
  const byType = discrepancies.reduce((acc, d) => { acc[d.type] = (acc[d.type] || 0) + 1; return acc; }, {});
  res.json({
    summary: {
      settlements: settlements.length,
      appTransactions: txRows.length,
      matched,
      discrepancies: discrepancies.length,
      byType,
      range: { from: since, to: until },
    },
    discrepancies: discrepancies.slice(0, 500),
    statementRef: q.statementRef || null,
  });
}));

export default router;
