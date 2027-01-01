export const STATUS_LABELS = {
  pending: 'En attente',
  processing: 'En cours',
  success: 'Réussi',
  failed: 'Échoué',
  cancelled: 'Annulé',
  ussd_pending: 'USSD à composer',
};

export const ROLE_LABELS = { client: 'Client', agent: 'Agent', admin: 'Administrateur' };
export const SCOPE_LABELS = { transaction: 'Par opération', daily: 'Journalier', monthly: 'Mensuel' };
export const SEVERITY_LABELS = { low: 'Faible', medium: 'Moyenne', high: 'Élevée', critical: 'Critique' };
export const ALERT_TYPE_LABELS = {
  velocity: 'Vélocité anormale',
  multiple_devices: 'Appareils multiples',
  high_amount: 'Montant élevé',
  repeated_failures: 'Échecs répétés',
  operator_prefix_mismatch: 'Préfixe/opérateur incohérent',
};

export function formatAr(value) {
  return `${Number(value || 0).toLocaleString('fr-FR').replace(/\u202F/g, ' ')} Ar`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });
}

export function statusBadge(status) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function severityBadge(sev) {
  return <span className={`badge sev-${sev}`}>{SEVERITY_LABELS[sev] || sev}</span>;
}

export function errorMessage(err) {
  if (!err) return '';
  if (err.details?.length) {
    return `${err.message} : ${err.details.map((d) => `${d.path ? `${d.path} — ` : ''}${d.message}`).join('; ')}`;
  }
  return err.message || String(err);
}
