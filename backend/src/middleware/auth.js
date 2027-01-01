import { pool } from '../db.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { unauthorized, forbidden, notFound } from '../utils/errors.js';

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function extractBearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractBearer(req);
  if (!token) throw unauthorized('UNAUTHORIZED', 'Jeton d’authentification manquant');
  const payload = verifyAccessToken(token);
  if (payload.typ !== 'access') throw unauthorized('INVALID_TOKEN', 'Type de jeton invalide');
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [payload.sub]);
  const user = rows[0];
  if (!user) throw unauthorized('USER_NOT_FOUND', 'Utilisateur introuvable');
  if (user.status !== 'active') throw forbidden('ACCOUNT_INACTIVE', 'Compte inactif ou suspendu');
  req.user = user;
  req.tokenPayload = payload;
  next();
});

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden('FORBIDDEN', 'Droits insuffisants pour cette ressource'));
    }
    return next();
  };
}

export function requireAdmin(req, res, next) {
  return requireRole('admin')(req, res, next);
}

export { notFound };
