import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { unauthorized } from './errors.js';

const ACCESS_SECRET = () => process.env.JWT_SECRET || 'dev-access-secret-change-me';
const REFRESH_SECRET = () => process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me';

export const ACCESS_TTL = Number(process.env.ACCESS_TOKEN_TTL_SECONDS || 900);
export const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30);
export const ONBOARDING_TTL = Number(process.env.ONBOARDING_TOKEN_TTL_SECONDS || 600);
export const APPROVAL_TTL = Number(process.env.APPROVAL_TOKEN_TTL_SECONDS || 120);

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function signAccessToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, typ: 'access' }, ACCESS_SECRET(), {
    expiresIn: ACCESS_TTL,
  });
}

export function signRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, typ: 'refresh', jti: crypto.randomUUID() },
    REFRESH_SECRET(),
    { expiresIn: `${REFRESH_TTL_DAYS}d` }
  );
}

export function verifyRefreshToken(token) {
  try {
    return jwt.verify(token, REFRESH_SECRET());
  } catch {
    throw unauthorized('INVALID_REFRESH_TOKEN', 'Session expirée, veuillez vous reconnecter');
  }
}

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, ACCESS_SECRET());
  } catch {
    throw unauthorized('INVALID_TOKEN', 'Session expirée ou invalide');
  }
}

export function signOnboardingToken(userId) {
  return jwt.sign({ sub: userId, typ: 'onboarding' }, ACCESS_SECRET(), {
    expiresIn: ONBOARDING_TTL,
  });
}

export function verifyOnboardingToken(token) {
  try {
    const payload = jwt.verify(token, ACCESS_SECRET());
    if (payload.typ !== 'onboarding') throw new Error('type');
    return payload;
  } catch {
    throw unauthorized('INVALID_ONBOARDING_TOKEN', "Jeton d'inscription invalide ou expiré");
  }
}

export function signApprovalToken(userId, purpose = 'withdrawal') {
  return jwt.sign({ sub: userId, typ: 'approval', purpose }, ACCESS_SECRET(), {
    expiresIn: APPROVAL_TTL,
  });
}

export function verifyApprovalToken(token, userId, purpose = 'withdrawal') {
  try {
    const payload = jwt.verify(token, ACCESS_SECRET());
    if (payload.typ !== 'approval' || payload.purpose !== purpose || payload.sub !== userId) {
      throw new Error('invalid');
    }
    return payload;
  } catch {
    throw unauthorized('INVALID_APPROVAL_TOKEN', 'Validation biométrique expirée, réessayez');
  }
}
