import { toLocalPhone } from '../../utils/phone.js';

/**
 * Solution de repli sans API opérateur : prépare le code USSD que l'utilisateur
 * ou l'agent compose pour exécuter le retrait. Le modèle USSD est paramétrable
 * dans le back-office (operators.ussd_template) car les codes évoluent.
 */
export const ussdAdapter = {
  mode: 'ussd',
  async initiate({ operator, phone, amount, reference }) {
    const local = toLocalPhone(phone);
    if (!local) {
      return { ok: false, failureCode: 'INVALID_NUMBER', failureMessage: 'Numéro invalide' };
    }
    const template = operator.ussd_template || '#111*1*{local_phone}*{amount}#';
    const ussdCode = template
      .replaceAll('{local_phone}', local)
      .replaceAll('{phone}', phone)
      .replaceAll('{amount}', String(amount));
    return {
      ok: true,
      status: 'ussd_pending',
      ussdCode,
      providerRef: `USSD-${reference}`,
    };
  },
};
