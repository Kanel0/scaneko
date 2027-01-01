import bcrypt from 'bcryptjs';
import { logAudit } from './audit.js';
import { unauthorized, locked, badRequest, forbidden } from '../utils/errors.js';
import { verifyApprovalToken } from '../utils/tokens.js';

/**
 * Vérifie le PIN avec verrouillage après N tentatives. Les tentatives sont persistées
 * même en cas d'échec (ne pas appeler dans une transaction qui serait annulée).
 */
export async function verifyPinAttempt(db, user, pin, ip = null) {
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw locked('ACCOUNT_LOCKED', 'Compte temporairement verrouillé après trop de tentatives', {
      lockedUntil: user.locked_until,
    });
  }
  if (!pin || typeof pin !== 'string') {
    throw badRequest('PIN_REQUIRED', 'Code PIN requis');
  }
  if (!user.pin_hash) {
    throw badRequest('PIN_NOT_SET', "Aucun code PIN n'est défini pour ce compte");
  }
  const ok = await bcrypt.compare(pin, user.pin_hash);
  if (ok) {
    if (user.pin_attempts !== 0 || user.locked_until) {
      await db.query('UPDATE users SET pin_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1', [user.id]);
    }
    return true;
  }
  const max = Number(process.env.PIN_MAX_ATTEMPTS || 3);
  const attempts = Number(user.pin_attempts || 0) + 1;
  if (attempts >= max) {
    const minutes = Number(process.env.PIN_LOCK_MINUTES || 15);
    const lockedUntil = new Date(Date.now() + minutes * 60_000);
    await db.query(
      'UPDATE users SET pin_attempts = $1, locked_until = $2, updated_at = now() WHERE id = $3',
      [attempts, lockedUntil, user.id]
    );
    await logAudit(db, {
      actorId: user.id,
      action: 'auth.account_locked',
      entity: 'user',
      entityId: user.id,
      details: { attempts, lockedUntil, ip },
      ip,
    });
    throw locked('PIN_LOCKED', `Compte verrouillé pendant ${minutes} minutes après ${max} tentatives erronées`, {
      lockedUntil: lockedUntil.toISOString(),
      remainingAttempts: 0,
    });
  }
  await db.query('UPDATE users SET pin_attempts = $1, updated_at = now() WHERE id = $2', [attempts, user.id]);
  await logAudit(db, {
    actorId: user.id,
    action: 'auth.pin_failed',
    entity: 'user',
    entityId: user.id,
    details: { attempts, ip },
    ip,
  });
  throw unauthorized('WRONG_PIN', 'Code PIN incorrect', { remainingAttempts: max - attempts });
}

/** Validation d'une opération par PIN ou par jeton d'approbation biométrique local. */
export async function verifyUserApproval(db, user, { pin, approvalToken }, ip = null) {
  if (user.status !== 'active') {
    throw forbidden('ACCOUNT_INACTIVE', 'Compte inactif ou suspendu');
  }
  if (approvalToken) {
    verifyApprovalToken(approvalToken, user.id, 'withdrawal');
    if (!user.biometric_enabled) {
      throw unauthorized('BIOMETRIC_DISABLED', "La validation biométrique n'est pas activée sur ce compte");
    }
    return { method: 'biometric' };
  }
  await verifyPinAttempt(db, user, pin, ip);
  return { method: 'pin' };
}
