import { isValidMalagasyMobile } from '../../utils/phone.js';

/**
 * Simulateur d'opérateur :
 *  - montant se terminant par 13  -> échec solde insuffisant
 *  - montant se terminant par 99  -> délai dépassé (timeout)
 *  - tout autre montant          -> succès
 *  - numéro invalide             -> échec immédiat
 * Les résultats finaux sont appliqués de façon asynchrone (MOCK_RESOLVE_DELAY_MS)
 * pour reproduire le suivi de statut et la tolérance aux coupures réseau.
 */
export function mockOutcome({ amount }) {
  const lastTwo = amount % 100;
  if (lastTwo === 13) {
    return { status: 'failed', failureCode: 'INSUFFICIENT_BALANCE', failureMessage: 'Solde insuffisant' };
  }
  if (lastTwo === 99) {
    return { status: 'failed', failureCode: 'PROVIDER_TIMEOUT', failureMessage: 'Délai dépassé chez l’opérateur' };
  }
  return { status: 'success' };
}

export const mockAdapter = {
  mode: 'mock',
  async initiate({ reference, phone, amount }) {
    if (!isValidMalagasyMobile(phone)) {
      return { ok: false, failureCode: 'INVALID_NUMBER', failureMessage: 'Numéro invalide' };
    }
    return {
      ok: true,
      providerRef: `MOCK-${reference}`,
      simulate: mockOutcome({ amount }),
    };
  },
};
