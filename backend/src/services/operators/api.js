/**
 * Emplacement d'intégration des vraies API opérateurs (Orange Money, Airtel Money, MVola).
 * Chaque opérateur expose un contrat différent et nécessite un contrat marchand + clés.
 * Voir docs/operators-integration.md. Tant que les identifiants ne sont pas configurés,
 * le mode API renvoie une erreur de service indisponible (jamais de faux succès).
 */
export const apiAdapter = {
  mode: 'api',
  async initiate() {
    return {
      ok: false,
      failureCode: 'SERVICE_UNAVAILABLE',
      failureMessage: 'Intégration API opérateur non configurée (voir docs/operators-integration.md)',
    };
  },
};
