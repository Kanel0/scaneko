import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { asyncHandler, authenticate, extractBearer } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import {
  badRequest, unauthorized, forbidden, conflict, notFound, tooMany,
} from '../utils/errors.js';
import { normalizeMalagasyPhone } from '../utils/phone.js';
import { generateOtp, isValidPinFormat, isWeakPin } from '../utils/pin.js';
import {
  ACCESS_TTL, APPROVAL_TTL, REFRESH_TTL_DAYS, hashToken,
  signAccessToken, signRefreshToken, verifyRefreshToken,
  signOnboardingToken, verifyOnboardingToken, verifyAccessToken, signApprovalToken,
} from '../utils/tokens.js';
import { verifyPinAttempt } from '../services/pin.js';
import { serializeUser, getLimitsForRole } from '../services/withdrawals.js';
import { logAudit } from '../services/audit.js';
import { sendNotification } from '../services/notifications.js';

const router = Router();
const isDev = () => process.env.NODE_ENV !== 'production';

const phoneField = z.string().min(6).max(30);
const registerSchema = z.object({
  phone: phoneField,
  fullName: z.string().trim().min(2).max(120),
});
const otpSchema = z.object({ phone: phoneField });
const verifyOtpSchema = z.object({ phone: phoneField, code: z.string().regex(/^\d{6}$/) });
const setPinSchema = z.object({ pin: z.string(), pinConfirm: z.string().optional() });
const loginSchema = z.object({
  phone: phoneField,
  pin: z.string().min(1),
  deviceId: z.string().max(160).optional(),
});
const refreshSchema = z.object({
  refreshToken: z.string().min(10),
  deviceId: z.string().max(160).optional(),
});
const logoutSchema = z.object({ refreshToken: z.string().min(10).optional() });
const changePinSchema = z.object({ currentPin: z.string(), newPin: z.string(), deviceId: z.string().max(160).optional() });
const patchMeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  biometricEnabled: z.boolean().optional(),
});
const approvalSchema = z.object({ refreshToken: z.string().min(10) });

async function issueTokens(db, user, deviceId = null) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, device_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [user.id, hashToken(refreshToken), deviceId || null, expiresAt]
  );
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL, user: serializeUser(user) };
}

function otpHash(phone, code) {
  return crypto.createHash('sha256').update(`${phone}:${code}`).digest('hex');
}

async function createAndSendOtp(user) {
  const since = await pool.query(
    `SELECT COUNT(*)::int AS count FROM otp_codes WHERE phone = $1 AND created_at > now() - interval '10 minutes'`,
    [user.phone]
  );
  if (since.rows[0].count >= 5) {
    throw tooMany('OTP_RATE_LIMIT', 'Trop de codes demandés, réessayez dans quelques minutes');
  }
  const code = generateOtp();
  const ttl = Number(process.env.OTP_TTL_MINUTES || 5);
  await pool.query('UPDATE otp_codes SET used_at = now() WHERE phone = $1 AND used_at IS NULL', [user.phone]);
  await pool.query(
    `INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1, $2, now() + ($3 || ' minutes')::interval)`,
    [user.phone, otpHash(user.phone, code), String(ttl)]
  );
  await sendNotification(pool, {
    userId: user.id,
    channel: 'sms',
    title: 'Code de vérification ScanMoney',
    body: `Votre code ScanMoney est ${code}. Valable ${ttl} minutes. Ne le partagez jamais.`,
    target: user.phone,
  });
  return { ttl, code };
}

router.post('/register', asyncHandler(async (req, res) => {
  const body = parse(registerSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide (ex. 034 12 345 67)');

  const existing = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  if (existing.rows[0]) {
    const status = existing.rows[0].status;
    if (status === 'active') throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro possède déjà un compte');
    if (status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu');
  }
  let user = existing.rows[0];
  if (!user) {
    const inserted = await pool.query(
      `INSERT INTO users (phone, full_name, role, status) VALUES ($1, $2, 'client', 'pending') RETURNING *`,
      [phone, body.fullName]
    );
    user = inserted.rows[0];
  } else {
    const updated = await pool.query('UPDATE users SET full_name = $2, updated_at = now() WHERE id = $1 RETURNING *', [user.id, body.fullName]);
    user = updated.rows[0];
  }
  const { ttl, code } = await createAndSendOtp(user);
  await logAudit(pool, { actorId: user.id, action: 'auth.register', entity: 'user', entityId: user.id, details: { phone }, ip: req.ip });
  res.status(201).json({
    message: 'Code de vérification envoyé par SMS',
    phone,
    expiresInSeconds: ttl * 60,
    ...(isDev() ? { devCode: code } : {}),
  });
}));

router.post('/resend-otp', asyncHandler(async (req, res) => {
  const body = parse(otpSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide');
  const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  const user = rows[0];
  if (!user) throw notFound('USER_NOT_FOUND', 'Aucun compte pour ce numéro');
  if (user.status === 'active') throw conflict('ALREADY_VERIFIED', 'Ce compte est déjà vérifié');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu');
  const { ttl, code } = await createAndSendOtp(user);
  res.json({ message: 'Nouveau code envoyé', phone, expiresInSeconds: ttl * 60, ...(isDev() ? { devCode: code } : {}) });
}));

router.post('/verify-otp', asyncHandler(async (req, res) => {
  const body = parse(verifyOtpSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide');
  const { rows: users } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  const user = users[0];
  if (!user) throw notFound('USER_NOT_FOUND', 'Aucun compte pour ce numéro');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu');

  const { rows: otps } = await pool.query(
    `SELECT * FROM otp_codes WHERE phone = $1 AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [phone]
  );
  const otp = otps[0];
  if (!otp) throw badRequest('OTP_EXPIRED', 'Code expiré ou introuvable, demandez un nouveau code');
  const maxAttempts = Number(process.env.OTP_MAX_ATTEMPTS || 5);
  if (otp.attempts >= maxAttempts) {
    await pool.query('UPDATE otp_codes SET used_at = now() WHERE id = $1', [otp.id]);
    throw tooMany('OTP_TOO_MANY_ATTEMPTS', 'Trop de tentatives, demandez un nouveau code');
  }
  const expected = Buffer.from(otp.code_hash, 'hex');
  const received = Buffer.from(otpHash(phone, body.code), 'hex');
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    await pool.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
    throw badRequest('INVALID_OTP', 'Code de vérification incorrect');
  }
  await pool.query('UPDATE otp_codes SET used_at = now() WHERE id = $1', [otp.id]);
  const { rows: updatedRows } = await pool.query(
    `UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, now()),
       status = CASE WHEN status = 'pending' THEN 'active' ELSE status END, updated_at = now()
     WHERE id = $1 RETURNING *`,
    [user.id]
  );
  const updated = updatedRows[0];
  await logAudit(pool, { actorId: updated.id, action: 'auth.otp_verified', entity: 'user', entityId: updated.id, details: {}, ip: req.ip });

  if (!updated.pin_hash) {
    return res.json({
      needsPin: true,
      onboardingToken: signOnboardingToken(updated.id),
      user: serializeUser(updated),
    });
  }
  const tokens = await issueTokens(pool, updated, body.deviceId || null);
  return res.json({ needsPin: false, ...tokens });
}));

router.post('/set-pin', asyncHandler(async (req, res) => {
  const body = parse(setPinSchema, req.body);
  const token = extractBearer(req);
  if (!token) throw unauthorized('UNAUTHORIZED', 'Jeton requis pour définir le PIN');
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    payload = null;
  }
  if (!payload) payload = verifyOnboardingToken(token);
  if (payload.typ !== 'onboarding' && payload.typ !== 'access') {
    throw unauthorized('INVALID_TOKEN', 'Jeton invalide');
  }
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [payload.sub]);
  const user = rows[0];
  if (!user) throw notFound('USER_NOT_FOUND', 'Utilisateur introuvable');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu');
  if (!user.phone_verified_at) throw forbidden('PHONE_NOT_VERIFIED', 'Vérifiez votre téléphone avant de définir le PIN');
  if (user.pin_hash) throw conflict('PIN_ALREADY_SET', 'Un code PIN est déjà défini pour ce compte');
  if (body.pinConfirm !== undefined && body.pin !== body.pinConfirm) {
    throw badRequest('PIN_MISMATCH', 'Les deux codes PIN ne correspondent pas');
  }
  if (!isValidPinFormat(body.pin)) throw badRequest('INVALID_PIN_FORMAT', 'Le PIN doit contenir 4 ou 6 chiffres');
  if (isWeakPin(body.pin)) throw badRequest('WEAK_PIN', 'PIN trop simple (suite ou chiffres identiques)');
  const hash = await bcrypt.hash(body.pin, 10);
  const { rows: updatedRows } = await pool.query(
    `UPDATE users SET pin_hash = $2, status = 'active', pin_attempts = 0, locked_until = NULL, updated_at = now()
     WHERE id = $1 RETURNING *`,
    [user.id, hash]
  );
  const updated = updatedRows[0];
  await logAudit(pool, { actorId: user.id, action: 'auth.pin_set', entity: 'user', entityId: user.id, details: {}, ip: req.ip });
  const tokens = await issueTokens(pool, updated, req.body.deviceId || null);
  res.status(201).json(tokens);
}));

router.post('/login', asyncHandler(async (req, res) => {
  const body = parse(loginSchema, req.body);
  const phone = normalizeMalagasyPhone(body.phone);
  if (!phone) throw badRequest('INVALID_NUMBER', 'Numéro malgache invalide');
  const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  const user = rows[0];
  if (!user) throw unauthorized('INVALID_CREDENTIALS', 'Numéro ou code PIN incorrect');
  if (user.status === 'pending') throw forbidden('PHONE_NOT_VERIFIED', 'Numéro non vérifié, activez votre compte avec le code SMS');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu');
  if (!user.pin_hash) throw conflict('PIN_NOT_SET', 'Aucun code PIN défini, connectez-vous par OTP puis créez votre PIN');

  await verifyPinAttempt(pool, user, body.pin, req.ip);
  const { rows: updatedRows } = await pool.query(
    `UPDATE users SET device_id = COALESCE($2, device_id), updated_at = now() WHERE id = $1 RETURNING *`,
    [user.id, body.deviceId || null]
  );
  const updated = updatedRows[0];
  await logAudit(pool, { actorId: user.id, action: 'auth.login_success', entity: 'user', entityId: user.id, details: {}, ip: req.ip });
  const tokens = await issueTokens(pool, updated, body.deviceId || null);
  res.json(tokens);
}));

router.post('/refresh', asyncHandler(async (req, res) => {
  const body = parse(refreshSchema, req.body);
  const payload = verifyRefreshToken(body.refreshToken);
  if (payload.typ !== 'refresh') throw unauthorized('INVALID_REFRESH_TOKEN', 'Jeton de rafraîchissement invalide');
  const tokenHash = hashToken(body.refreshToken);
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM refresh_tokens WHERE token_hash = $1 AND user_id = $2
         AND revoked_at IS NULL AND expires_at > now() FOR UPDATE`,
      [tokenHash, payload.sub]
    );
    if (!rows[0]) throw unauthorized('REFRESH_TOKEN_REVOKED', 'Session expirée, reconnectez-vous');
    const { rows: users } = await client.query('SELECT * FROM users WHERE id = $1', [payload.sub]);
    const user = users[0];
    if (!user || user.status !== 'active') throw forbidden('ACCOUNT_INACTIVE', 'Compte inactif');
    await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [rows[0].id]);
    const tokens = await issueTokens(client, user, body.deviceId || rows[0].device_id || null);
    return tokens;
  });
  res.json(result);
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const body = parse(logoutSchema, req.body || {});
  if (body.refreshToken) {
    await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(body.refreshToken)]);
  }
  res.json({ message: 'Déconnexion effectuée' });
}));

router.post('/approval', authenticate, asyncHandler(async (req, res) => {
  const body = parse(approvalSchema, req.body);
  if (!req.user.biometric_enabled) {
    throw forbidden('BIOMETRIC_DISABLED', 'La validation biométrique n’est pas activée sur ce compte');
  }
  const payload = verifyRefreshToken(body.refreshToken);
  if (payload.sub !== req.user.id) throw unauthorized('INVALID_REFRESH_TOKEN', 'Session invalide');
  const { rows } = await pool.query(
    `SELECT id FROM refresh_tokens WHERE token_hash = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()`,
    [hashToken(body.refreshToken), req.user.id]
  );
  if (!rows[0]) throw unauthorized('REFRESH_TOKEN_REVOKED', 'Session expirée, reconnectez-vous');
  const approvalToken = signApprovalToken(req.user.id, 'withdrawal');
  await logAudit(pool, { actorId: req.user.id, action: 'auth.biometric_approval', entity: 'user', entityId: req.user.id, details: {}, ip: req.ip });
  res.json({ approvalToken, expiresInSeconds: APPROVAL_TTL });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const limits = await getLimitsForRole(pool, req.user.role);
  res.json({ user: serializeUser(req.user), limits });
}));

router.patch('/me', authenticate, asyncHandler(async (req, res) => {
  const body = parse(patchMeSchema, req.body);
  const { rows } = await pool.query(
    `UPDATE users SET full_name = COALESCE($2, full_name),
       biometric_enabled = COALESCE($3, biometric_enabled), updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.user.id, body.fullName ?? null, body.biometricEnabled ?? null]
  );
  await logAudit(pool, { actorId: req.user.id, action: 'auth.profile_updated', entity: 'user', entityId: req.user.id, details: body, ip: req.ip });
  res.json({ user: serializeUser(rows[0]) });
}));

router.post('/change-pin', authenticate, asyncHandler(async (req, res) => {
  const body = parse(changePinSchema, req.body);
  await verifyPinAttempt(pool, req.user, body.currentPin, req.ip);
  if (!isValidPinFormat(body.newPin)) throw badRequest('INVALID_PIN_FORMAT', 'Le PIN doit contenir 4 ou 6 chiffres');
  if (isWeakPin(body.newPin)) throw badRequest('WEAK_PIN', 'PIN trop simple (suite ou chiffres identiques)');
  if (body.currentPin === body.newPin) throw badRequest('PIN_UNCHANGED', 'Le nouveau PIN doit être différent');
  const hash = await bcrypt.hash(body.newPin, 10);
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE users SET pin_hash = $2, pin_attempts = 0, locked_until = NULL, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [req.user.id, hash]
    );
    await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [req.user.id]);
    await logAudit(client, { actorId: req.user.id, action: 'auth.pin_changed', entity: 'user', entityId: req.user.id, details: {}, ip: req.ip });
    const tokens = await issueTokens(client, rows[0], body.deviceId || null);
    return tokens;
  });
  res.json(result);
}));

export default router;
