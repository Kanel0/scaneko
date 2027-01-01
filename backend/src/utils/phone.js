const VALID_PREFIXES = ['32', '33', '34', '37', '38'];
const VALID_MG_REGEX = /^\+261(32|33|34|37|38)\d{7}$/;

/**
 * Normalise un numéro malgache vers le format international +261XXXXXXXXX.
 * Formats acceptés : 034 XX XXX XX, +261 34 XX XXX XX, 261 34 XX XXX XX, 34 XX XXX XX.
 * Retourne null si le numéro n'est pas un mobile malgache valide.
 */
export function normalizeMalagasyPhone(input) {
  if (input === null || input === undefined) return null;
  let raw = String(input).trim();
  if (!raw) return null;
  // OCR peut produire des espaces insécables, tirets, points, parenthèses.
  raw = raw.replace(/[\s.\-()\u00A0\u202F]/g, '');
  // Remplace un éventuel préfixe international 00261.
  if (raw.startsWith('00261')) raw = `+${raw.slice(2)}`;
  let digits;
  if (raw.startsWith('+261')) {
    digits = raw.slice(4);
  } else if (raw.startsWith('261')) {
    digits = raw.slice(3);
  } else if (raw.startsWith('0')) {
    digits = raw.slice(1);
  } else if (/^\d{9}$/.test(raw)) {
    digits = raw;
  } else {
    return null;
  }
  if (!/^\d{9}$/.test(digits)) return null;
  if (!VALID_PREFIXES.includes(digits.slice(0, 2))) return null;
  const normalized = `+261${digits}`;
  return VALID_MG_REGEX.test(normalized) ? normalized : null;
}

export function isValidMalagasyMobile(phone) {
  return typeof phone === 'string' && VALID_MG_REGEX.test(phone);
}

/** Extrait tous les numéros malgaches valides d'un texte OCR (dédoublonnés, normalisés). */
export function extractPhoneNumbers(text) {
  if (!text) return [];
  const found = new Set();
  const compact = String(text).replace(/\u00A0/g, ' ');

  // Format international ou local avec séparateurs éventuels.
  const withSeparators = /(?:\+?261|0)[\s.\-]?(?:32|33|34|37|38)(?:[\s.\-]?\d){7}/g;
  for (const match of compact.matchAll(withSeparators)) {
    const normalized = normalizeMalagasyPhone(match[0]);
    if (normalized) found.add(normalized);
  }

  // Format sans le 0 initial (9 chiffres), ex. 34 12 345 67.
  const bare = /\b(?:32|33|34|37|38)(?:[\s.\-]?\d){7}\b/g;
  for (const match of compact.matchAll(bare)) {
    const normalized = normalizeMalagasyPhone(match[0]);
    if (normalized) found.add(normalized);
  }
  return [...found];
}

/** Détecte l'opérateur à partir du préfixe. operators: [{code, prefixes: [...]}] */
export function detectOperator(phone, operators) {
  const normalized = normalizeMalagasyPhone(phone);
  if (!normalized || !Array.isArray(operators)) return null;
  const prefix = normalized.slice(4, 6);
  return operators.find((op) => Array.isArray(op.prefixes) && op.prefixes.includes(prefix)) || null;
}

/** Convertit +261XXXXXXXXX en numéro local 0XXXXXXXXX (pour USSD). */
export function toLocalPhone(phone) {
  const normalized = normalizeMalagasyPhone(phone);
  if (!normalized) return null;
  return `0${normalized.slice(4)}`;
}

/** Masque un numéro pour les logs : +26134****001 */
export function maskPhone(phone) {
  if (!phone || phone.length < 7) return '***';
  return `${phone.slice(0, 6)}****${phone.slice(-3)}`;
}
