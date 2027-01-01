export const PIN_LENGTHS = [4, 6];

export function isValidPinFormat(pin) {
  return typeof pin === 'string' && PIN_LENGTHS.includes(pin.length) && /^\d+$/.test(pin);
}

/** Refuse les PIN trop faibles : chiffres identiques ou suites simples. */
export function isWeakPin(pin) {
  if (!isValidPinFormat(pin)) return true;
  if (/^(\d)\1+$/.test(pin)) return true;
  const digits = pin.split('').map(Number);
  let ascending = true;
  let descending = true;
  for (let i = 1; i < digits.length; i += 1) {
    if (digits[i] !== digits[i - 1] + 1) ascending = false;
    if (digits[i] !== digits[i - 1] - 1) descending = false;
  }
  return ascending || descending;
}

export function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
