import crypto from 'node:crypto';
import { pool, withTransaction } from '../db.js';
import { badRequest, notFound, forbidden, conflict, ApiError } from '../utils/errors.js';
import { normalizeMalagasyPhone, detectOperator } from '../utils/phone.js';
import { computeFee } from '../utils/money.js';
import { getOperatorAdapter } from './operators/index.js';
import { logAudit } from './audit.js';
import { notifyStatusChange } from './notifications.js';
import { evaluateFraud, ACTIVE_STATUSES } from './fraud.js';
import { verifyUserApproval } from './pin.js';

export function serializeTransaction(row, events = null) {
  const out = {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    clientPhone: row.client_phone,
    operatorCode: row.operator_code,
    amount: Number(row.amount),
    fee: Number(row.fee),
    total: Number(row.total),
    status: row.status,
    failureCode: row.failure_code || null,
    failureMessage: row.failure_message || null,
    ussdCode: row.ussd_code || null,
    providerRef: row.provider_ref || null,
    deviceId: row.device_id || null,
    metadata: row.metadata || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
  };
  if (events) {
    out.events = events.map((e) => ({
      id: Number(e.id),
      status: e.status,
      message: e.message,
      createdAt: e.created_at,
    }));
  }
  return out;
}

export function serializeUser(row) {
  return {
    id: row.id,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    biometricEnabled: row.biometric_enabled,
    phoneVerifiedAt: row.phone_verified_at,
    createdAt: row.created_at,
  };
}

function generateReference() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SM-${y}${m}${d}-${rand}`;
}

export async function getOperator(db, code) {
  const { rows } = await db.query('SELECT * FROM operators WHERE code = $1', [code]);
  return rows[0] || null;
}

export async function computeQuote(db, operatorCode, amount) {
  const operator = await getOperator(db, operatorCode);
  if (!operator || !operator.enabled) {
    throw badRequest('INVALID_OPERATOR', 'Opérateur inconnu ou désactivé');
  }
  const { rows: tiers } = await db.query(
    'SELECT min_amount, max_amount, fixed_fee, percent FROM fee_tiers WHERE operator_code = $1 ORDER BY min_amount',
    [operatorCode]
  );
  let fee;
  try {
    fee = computeFee(tiers, amount);
  } catch {
    throw badRequest('AMOUNT_OUT_OF_RANGE', 'Montant hors des limites de frais configurées');
  }
  return { operator, operatorCode, operatorName: operator.service_name, amount, fee, total: amount + fee };
}

export async function getLimitsForRole(db, role) {
  const { rows } = await db.query('SELECT scope, max_amount FROM limits WHERE role = $1', [role]);
  return rows.reduce((acc, row) => {
    acc[row.scope] = Number(row.max_amount);
    return acc;
  }, {});
}

async function checkLimits(db, user, amount) {
  const limits = await getLimitsForRole(db, user.role);
  if (limits.transaction !== undefined && amount > limits.transaction) {
    throw badRequest('LIMIT_EXCEEDED', `Plafond par opération dépassé (max ${limits.transaction} Ar)`, {
      scope: 'transaction',
      limit: limits.transaction,
      amount,
    });
  }
  const daily = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND status = ANY($2::text[]) AND created_at >= date_trunc('day', now())`,
    [user.id, ACTIVE_STATUSES]
  );
  const usedToday = Number(daily.rows[0].total);
  if (limits.daily !== undefined && usedToday + amount > limits.daily) {
    throw badRequest('LIMIT_EXCEEDED', `Plafond journalier dépassé (max ${limits.daily} Ar)`, {
      scope: 'daily',
      limit: limits.daily,
      used: usedToday,
      remaining: Math.max(0, limits.daily - usedToday),
    });
  }
  const monthly = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND status = ANY($2::text[]) AND created_at >= date_trunc('month', now())`,
    [user.id, ACTIVE_STATUSES]
  );
  const usedMonth = Number(monthly.rows[0].total);
  if (limits.monthly !== undefined && usedMonth + amount > limits.monthly) {
    throw badRequest('LIMIT_EXCEEDED', `Plafond mensuel dépassé (max ${limits.monthly} Ar)`, {
      scope: 'monthly',
      limit: limits.monthly,
      used: usedMonth,
      remaining: Math.max(0, limits.monthly - usedMonth),
    });
  }
}

export async function getTransactionWithEvents(db, id) {
  const { rows } = await db.query('SELECT * FROM transactions WHERE id = $1', [id]);
  if (!rows[0]) throw notFound('TRANSACTION_NOT_FOUND', 'Transaction introuvable');
  const events = await db.query(
    'SELECT * FROM transaction_events WHERE transaction_id = $1 ORDER BY created_at ASC, id ASC',
    [id]
  );
  return { row: rows[0], events: events.rows };
}

export async function getTransactionForUser(db, id, user) {
  const { row, events } = await getTransactionWithEvents(db, id);
  if (row.user_id !== user.id && user.role !== 'admin') {
    throw forbidden('TRANSACTION_FORBIDDEN', "Vous n'avez pas accès à cette transaction");
  }
  return { transaction: serializeTransaction(row, events), row };
}

/**
 * Change le statut d'une transaction de manière atomique et idempotente.
 * Retourne { row, changed }. Une transaction terminale (success/failed/cancelled)
 * ne peut plus changer de statut.
 */
export async function transitionTransaction(txId, newStatus, opts = {}) {
  const { providerRef, ussdCode, failureCode, failureMessage, message, actorId = null, source = 'system' } = opts;
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [txId]);
    if (!rows[0]) throw notFound('TRANSACTION_NOT_FOUND', 'Transaction introuvable');
    const tx = rows[0];
    const terminal = ['success', 'failed', 'cancelled'];
    if (tx.status === newStatus || terminal.includes(tx.status)) {
      return { row: tx, changed: false };
    }
    const isTerminal = terminal.includes(newStatus);
    const { rows: updatedRows } = await client.query(
      `UPDATE transactions SET
         status = $2,
         provider_ref = COALESCE($3, provider_ref),
         ussd_code = COALESCE($4, ussd_code),
         failure_code = COALESCE($5, failure_code),
         failure_message = COALESCE($6, failure_message),
         completed_at = CASE WHEN $7 THEN now() ELSE completed_at END,
         updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [txId, newStatus, providerRef || null, ussdCode || null, failureCode || null, failureMessage || null, isTerminal]
    );
    const updated = updatedRows[0];
    await client.query(
      'INSERT INTO transaction_events (transaction_id, status, message) VALUES ($1, $2, $3)',
      [txId, newStatus, message || null]
    );
    await notifyStatusChange(client, updated, newStatus);
    await logAudit(client, {
      actorId,
      action: `withdrawal.${newStatus}`,
      entity: 'transaction',
      entityId: txId,
      details: { reference: tx.reference, status: newStatus, source, failureCode: failureCode || null },
    });
    return { row: updated, changed: true };
  });
}

export async function resolveMockTransaction(txId, outcome) {
  if (outcome.status === 'success') {
    await transitionTransaction(txId, 'success', {
      message: 'Retrait confirmé par l’opérateur',
      source: 'mock',
    });
  } else {
    await transitionTransaction(txId, 'failed', {
      failureCode: outcome.failureCode || 'PROVIDER_ERROR',
      failureMessage: outcome.failureMessage || 'Échec du retrait',
      message: outcome.failureMessage || 'Échec du retrait',
      source: 'mock',
    });
  }
}

function scheduleMockResolution(txId, outcome) {
  const delay = Number(process.env.MOCK_RESOLVE_DELAY_MS ?? 1500);
  const timer = setTimeout(() => {
    resolveMockTransaction(txId, outcome).catch((err) => {
      console.error('[mock] erreur de résolution', err.message);
    });
  }, Math.max(0, delay));
  if (typeof timer.unref === 'function') timer.unref();
}

export async function createWithdrawal({ user, input, idempotencyKey, deviceId = null, ip = null }) {
  if (!idempotencyKey || idempotencyKey.length < 8) {
    throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'En-tête Idempotency-Key requis (min. 8 caractères)');
  }

  const existingRes = await pool.query(
    'SELECT * FROM transactions WHERE user_id = $1 AND idempotency_key = $2',
    [user.id, idempotencyKey]
  );
  if (existingRes.rows[0]) {
    const { transaction } = await getTransactionForUser(pool, existingRes.rows[0].id, user);
    return { transaction, replayed: true };
  }

  const clientPhone = normalizeMalagasyPhone(input.phone);
  if (!clientPhone) {
    throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide (ex. 034 12 345 67)');
  }
  const operator = await getOperator(pool, input.operatorCode);
  if (!operator || !operator.enabled) {
    throw badRequest('INVALID_OPERATOR', 'Opérateur inconnu ou désactivé');
  }
  const allOperators = (await pool.query('SELECT code, prefixes FROM operators')).rows;
  const detected = detectOperator(clientPhone, allOperators);
  const metadata = {
    detectedOperatorCode: detected ? detected.code : null,
    manualOverride: Boolean(detected && detected.code !== input.operatorCode),
    verificationMethod: null,
  };
  if (!detected || detected.code !== input.operatorCode) metadata.manualOperatorSelection = true;

  // Validation PIN / biométrie hors transaction pour persister les tentatives échouées.
  const { rows: freshUsers } = await pool.query('SELECT * FROM users WHERE id = $1', [user.id]);
  if (!freshUsers[0]) throw notFound('USER_NOT_FOUND', 'Utilisateur introuvable');
  const verification = await verifyUserApproval(pool, freshUsers[0], {
    pin: input.pin,
    approvalToken: input.approvalToken,
  }, ip);
  metadata.verificationMethod = verification.method;

  let created;
  try {
    created = await withTransaction(async (client) => {
      const { rows: dup } = await client.query(
        'SELECT * FROM transactions WHERE user_id = $1 AND idempotency_key = $2',
        [user.id, idempotencyKey]
      );
      if (dup[0]) return { replayId: dup[0].id };

      const quote = await computeQuote(client, input.operatorCode, input.amount);
      await checkLimits(client, freshUsers[0], input.amount);

      const reference = generateReference();
      const { rows: txRows } = await client.query(
        `INSERT INTO transactions
           (reference, user_id, client_phone, operator_code, amount, fee, total, status,
            idempotency_key, device_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10::jsonb)
         RETURNING *`,
        [
          reference,
          user.id,
          clientPhone,
          input.operatorCode,
          input.amount,
          quote.fee,
          quote.total,
          idempotencyKey,
          deviceId,
          JSON.stringify(metadata),
        ]
      );
      const tx = txRows[0];
      await client.query(
        'INSERT INTO transaction_events (transaction_id, status, message) VALUES ($1, $2, $3)',
        [tx.id, 'pending', 'Demande de retrait créée']
      );
      await logAudit(client, {
        actorId: user.id,
        action: 'withdrawal.create',
        entity: 'transaction',
        entityId: tx.id,
        details: {
          reference,
          phone: clientPhone,
          operatorCode: input.operatorCode,
          amount: input.amount,
          fee: quote.fee,
          total: quote.total,
          verificationMethod: verification.method,
          ip,
        },
        ip,
      });
      await evaluateFraud(client, { user: freshUsers[0], transaction: tx, deviceId });
      return { tx, operator: quote.operator };
    });
  } catch (err) {
    if (err && err.code === '23505') {
      // Course sur la clé d'idempotence : renvoyer la transaction existante.
      const { rows } = await pool.query(
        'SELECT * FROM transactions WHERE user_id = $1 AND idempotency_key = $2',
        [user.id, idempotencyKey]
      );
      if (rows[0]) {
        const { transaction } = await getTransactionForUser(pool, rows[0].id, user);
        return { transaction, replayed: true };
      }
    }
    throw err;
  }

  if (created.replayId) {
    const { transaction } = await getTransactionForUser(pool, created.replayId, user);
    return { transaction, replayed: true };
  }

  const tx = created.tx;
  const adapter = getOperatorAdapter(created.operator);
  let result;
  try {
    result = await adapter.initiate({
      operator: created.operator,
      reference: tx.reference,
      phone: clientPhone,
      amount: input.amount,
    });
  } catch (err) {
    console.error('[operator] échec initiation', err.message);
    result = { ok: false, failureCode: 'SERVICE_UNAVAILABLE', failureMessage: 'Service opérateur indisponible' };
  }

  if (!result.ok) {
    await transitionTransaction(tx.id, 'failed', {
      failureCode: result.failureCode || 'PROVIDER_ERROR',
      failureMessage: result.failureMessage || 'Échec de la demande',
      message: result.failureMessage || 'Échec de la demande',
      actorId: user.id,
      source: `operator:${created.operator.code}`,
    });
  } else if (result.status === 'ussd_pending') {
    await transitionTransaction(tx.id, 'ussd_pending', {
      providerRef: result.providerRef,
      ussdCode: result.ussdCode,
      message: `Code USSD généré : ${result.ussdCode}`,
      actorId: user.id,
      source: 'operator:ussd',
    });
  } else {
    await transitionTransaction(tx.id, 'processing', {
      providerRef: result.providerRef,
      message: `En cours de traitement chez ${created.operator.service_name}`,
      actorId: user.id,
      source: `operator:${adapter.mode}`,
    });
    if (adapter.mode === 'mock' && result.simulate) {
      scheduleMockResolution(tx.id, result.simulate);
    }
  }

  const { transaction } = await getTransactionForUser(pool, tx.id, user);
  return { transaction, replayed: false };
}

export function buildTransactionFilters(userId, filters = {}) {
  const where = ['t.user_id = $1'];
  const params = [userId];
  const add = (clause, value) => {
    params.push(value);
    where.push(clause.replace('?', `$${params.length}`));
  };
  if (filters.status) add('t.status = ?', filters.status);
  if (filters.operatorCode) add('t.operator_code = ?', filters.operatorCode);
  if (filters.dateFrom) add('t.created_at >= ?', filters.dateFrom);
  if (filters.dateTo) add('t.created_at <= ?', filters.dateTo);
  if (filters.minAmount !== undefined) add('t.amount >= ?', filters.minAmount);
  if (filters.maxAmount !== undefined) add('t.amount <= ?', filters.maxAmount);
  return { whereSql: where.join(' AND '), params };
}

export async function listTransactions(db, { userId, filters = {}, page = 1, limit = 20 }) {
  const { whereSql, params } = buildTransactionFilters(userId, filters);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;
  const totalRes = await db.query(`SELECT COUNT(*)::int AS count FROM transactions t WHERE ${whereSql}`, params);
  const { rows } = await db.query(
    `SELECT t.* FROM transactions t WHERE ${whereSql}
     ORDER BY t.created_at DESC, t.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, safeLimit, offset]
  );
  return {
    items: rows.map((r) => serializeTransaction(r)),
    total: totalRes.rows[0].count,
    page: safePage,
    limit: safeLimit,
  };
}

export async function listTransactionsForExport(db, { userId, filters = {} }) {
  const { whereSql, params } = buildTransactionFilters(userId, filters);
  const { rows } = await db.query(
    `SELECT t.* FROM transactions t WHERE ${whereSql} ORDER BY t.created_at DESC LIMIT 5000`,
    params
  );
  return rows.map((r) => serializeTransaction(r));
}

export async function transitionByProviderRef(providerRef, status, opts = {}) {
  const { rows } = await pool.query('SELECT id FROM transactions WHERE provider_ref = $1 ORDER BY created_at DESC LIMIT 1', [providerRef]);
  if (!rows[0]) throw notFound('TRANSACTION_NOT_FOUND', 'Référence opérateur inconnue');
  const mapped = status === 'success' ? 'success' : status === 'cancelled' ? 'cancelled' : status === 'processing' ? 'processing' : 'failed';
  return transitionTransaction(rows[0].id, mapped, {
    failureCode: mapped === 'failed' ? opts.failureCode || 'PROVIDER_REJECTED' : undefined,
    failureMessage: mapped === 'failed' ? opts.failureMessage || 'Refusé par l’opérateur' : undefined,
    message: opts.message || `Statut opérateur : ${status}`,
    source: 'webhook',
  });
}

export { ApiError, conflict };
