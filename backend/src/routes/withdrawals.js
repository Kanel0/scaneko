import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { asyncHandler, authenticate } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { badRequest, conflict, notFound, forbidden } from '../utils/errors.js';
import { isUuid } from '../utils/validation.js';
import {
  computeQuote, getLimitsForRole, createWithdrawal, getTransactionForUser,
  getTransactionWithEvents, serializeTransaction, listTransactions,
  listTransactionsForExport, transitionTransaction,
} from '../services/withdrawals.js';
import { normalizeMalagasyPhone } from '../utils/phone.js';
import { buildReceiptPdf, buildHistoryPdf, buildHistoryCsv, STATUS_LABELS } from '../services/pdf.js';

const router = Router();
router.use(authenticate);

const amountField = z.number().int().min(100, 'Montant minimum : 100 Ar').max(10_000_000);

router.post('/quote', asyncHandler(async (req, res) => {
  const body = parse(z.object({ operatorCode: z.string().min(2).max(20), amount: amountField }), req.body);
  const quote = await computeQuote(pool, body.operatorCode, body.amount);
  const limits = await getLimitsForRole(pool, req.user.role);
  res.json({
    quote: {
      operatorCode: quote.operatorCode,
      operatorName: quote.operatorName,
      amount: quote.amount,
      fee: quote.fee,
      total: quote.total,
    },
    limits,
  });
}));

const createSchema = z.object({
  phone: z.string().min(6).max(30),
  operatorCode: z.string().min(2).max(20),
  amount: amountField,
  pin: z.string().optional(),
  approvalToken: z.string().optional(),
  idempotencyKey: z.string().min(8).max(120).optional(),
  deviceId: z.string().max(160).optional(),
}).refine((d) => d.pin || d.approvalToken, { message: 'Code PIN ou validation biométrique requis', path: ['pin'] });

router.post('/', asyncHandler(async (req, res) => {
  const body = parse(createSchema, req.body);
  const idempotencyKey = req.get('Idempotency-Key') || body.idempotencyKey;
  if (!idempotencyKey) throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'En-tête Idempotency-Key requis');
  const deviceId = req.get('X-Device-Id') || body.deviceId || req.user.device_id || null;
  const { transaction, replayed } = await createWithdrawal({
    user: req.user,
    input: body,
    idempotencyKey,
    deviceId,
    ip: req.ip,
  });
  res.status(replayed ? 200 : 201).json({ transaction, replayed });
}));

const dateString = z.string().refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Date invalide' });

const listQuerySchema = z.object({
  status: z.enum(['pending', 'processing', 'success', 'failed', 'cancelled', 'ussd_pending']).optional(),
  operatorCode: z.string().min(2).max(20).optional(),
  dateFrom: dateString.optional(),
  dateTo: dateString.optional(),
  minAmount: z.coerce.number().int().nonnegative().optional(),
  maxAmount: z.coerce.number().int().nonnegative().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function normalizeFilters(q) {
  const filters = { ...q };
  if (filters.dateFrom) filters.dateFrom = new Date(filters.dateFrom).toISOString();
  if (filters.dateTo) filters.dateTo = new Date(filters.dateTo).toISOString();
  delete filters.page;
  delete filters.limit;
  return filters;
}

router.get('/', asyncHandler(async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  const result = await listTransactions(pool, {
    userId: req.user.id,
    filters: normalizeFilters(q),
    page: q.page,
    limit: q.limit,
  });
  res.json({
    ...result,
    operators: (await pool.query('SELECT code, service_name FROM operators')).rows.reduce((acc, r) => {
      acc[r.code] = r.service_name;
      return acc;
    }, {}),
  });
}));

const exportQuerySchema = listQuerySchema.extend({
  format: z.enum(['csv', 'pdf']).default('csv'),
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});

router.get('/export', asyncHandler(async (req, res) => {
  const q = parse(exportQuerySchema, req.query);
  const items = await listTransactionsForExport(pool, { userId: req.user.id, filters: normalizeFilters(q) });
  const { rows: operators } = await pool.query('SELECT * FROM operators');
  const operatorsByCode = Object.fromEntries(operators.map((o) => [o.code, { ...o, serviceName: o.service_name }]));
  const stamp = new Date().toISOString().slice(0, 10);
  if (q.format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="scanmoney-historique-${stamp}.pdf"`);
    const doc = buildHistoryPdf(items, req.user, operatorsByCode);
    doc.pipe(res);
    return;
  }
  const csv = buildHistoryCsv(items, operatorsByCode);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="scanmoney-historique-${stamp}.csv"`);
  res.send(csv);
}));

function assertUuid(id) {
  if (!isUuid(id)) throw notFound('TRANSACTION_NOT_FOUND', 'Transaction introuvable');
}

router.get('/:id', asyncHandler(async (req, res) => {
  assertUuid(req.params.id);
  const { transaction } = await getTransactionForUser(pool, req.params.id, req.user);
  res.json({ transaction, statusLabels: STATUS_LABELS });
}));

router.get('/:id/receipt', asyncHandler(async (req, res) => {
  assertUuid(req.params.id);
  const { transaction } = await getTransactionForUser(pool, req.params.id, req.user);
  const { rows } = await pool.query('SELECT * FROM operators WHERE code = $1', [transaction.operatorCode]);
  const operator = rows[0];
  res.json({
    receipt: {
      ...transaction,
      operatorName: operator ? operator.service_name : transaction.operatorCode,
      statusLabel: STATUS_LABELS[transaction.status] || transaction.status,
      generatedAt: new Date().toISOString(),
    },
  });
}));

router.get('/:id/receipt.pdf', asyncHandler(async (req, res) => {
  assertUuid(req.params.id);
  const { transaction } = await getTransactionForUser(pool, req.params.id, req.user);
  const { rows } = await pool.query('SELECT * FROM operators WHERE code = $1', [transaction.operatorCode]);
  const operator = rows[0];
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="recu-${transaction.reference}.pdf"`);
  const doc = buildReceiptPdf(transaction, operator);
  doc.pipe(res);
}));

router.post('/:id/cancel', asyncHandler(async (req, res) => {
  assertUuid(req.params.id);
  const { row } = await getTransactionForUser(pool, req.params.id, req.user);
  if (!['pending', 'processing', 'ussd_pending'].includes(row.status)) {
    throw conflict('CANNOT_CANCEL', `Impossible d’annuler une opération au statut ${row.status}`);
  }
  const { row: updated, changed } = await transitionTransaction(row.id, 'cancelled', {
    message: 'Annulé par l’utilisateur',
    actorId: req.user.id,
    source: 'user',
  });
  if (!changed) throw conflict('CANNOT_CANCEL', 'L’opération a déjà été finalisée');
  const { transaction } = await getTransactionWithEvents(pool, updated.id).then(({ row: r, events }) => ({
    transaction: serializeTransaction(r, events),
  }));
  res.json({ transaction });
}));

router.post('/:id/confirm-ussd', asyncHandler(async (req, res) => {
  assertUuid(req.params.id);
  const body = parse(z.object({ confirmed: z.boolean() }), req.body);
  const { row, events } = await getTransactionWithEvents(pool, req.params.id);
  if (row.user_id !== req.user.id && !['agent', 'admin'].includes(req.user.role)) {
    throw forbidden('TRANSACTION_FORBIDDEN', "Vous n'avez pas accès à cette transaction");
  }
  if (row.status !== 'ussd_pending') {
    throw conflict('INVALID_STATE', 'Cette opération n’attend pas de confirmation USSD');
  }
  if (body.confirmed) {
    await transitionTransaction(row.id, 'success', {
      message: 'Retrait confirmé après code USSD',
      actorId: req.user.id,
      source: 'ussd',
    });
  } else {
    await transitionTransaction(row.id, 'failed', {
      failureCode: 'USSD_DECLINED',
      failureMessage: 'Retrait USSD non confirmé',
      message: 'Retrait USSD non confirmé',
      actorId: req.user.id,
      source: 'ussd',
    });
  }
  const fresh = await getTransactionWithEvents(pool, row.id);
  res.json({ transaction: serializeTransaction(fresh.row, fresh.events), previousStatus: row.status, eventsCount: events.length });
}));

export default router;
