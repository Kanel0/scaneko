/** Frais = fixed + montant * percent / 100, arrondis aux 100 Ar supérieurs (indicatif). */
export function computeFee(tiers, amount) {
  if (!Array.isArray(tiers) || tiers.length === 0) {
    throw new Error('Aucun barème de frais configuré');
  }
  const tier = tiers.find(
    (t) => amount >= Number(t.min_amount) && amount <= Number(t.max_amount)
  );
  if (!tier) {
    throw new Error('Montant hors barème de frais');
  }
  const fixed = Number(tier.fixed_fee);
  const percent = Number(tier.percent);
  const rawFee = fixed + (amount * percent) / 100;
  const rounded = Math.ceil(rawFee / 100) * 100;
  return Math.max(100, Math.round(rounded));
}

export function formatAriary(amount) {
  return `${Number(amount).toLocaleString('fr-FR').replace(/\u202F/g, ' ')} Ar`;
}
