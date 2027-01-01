import { describe, expect, it } from 'vitest';
import {
  STATUS_LABELS,
  ROLE_LABELS,
  SCOPE_LABELS,
  SEVERITY_LABELS,
  ALERT_TYPE_LABELS,
  formatAr,
  formatDate,
  statusBadge,
  severityBadge,
  errorMessage,
} from '../src/utils.jsx';

describe('utils', () => {
  it('formate les montants en Ariary', () => {
    expect(formatAr(0)).toBe('0 Ar');
    expect(formatAr(12500)).toBe('12 500 Ar');
    expect(formatAr(2000000)).toBe('2 000 000 Ar');
    expect(formatAr(undefined)).toBe('0 Ar');
  });

  it('formate les dates et gère les valeurs invalides', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('date-invalide')).toBe('—');
    const iso = new Date(2026, 0, 2, 3, 4, 5).toISOString();
    expect(formatDate(iso)).toContain('2026');
  });

  it('retourne les libellés de statut et de rôle', () => {
    expect(STATUS_LABELS.success).toBe('Réussi');
    expect(STATUS_LABELS.failed).toBe('Échoué');
    expect(STATUS_LABELS.ussd_pending).toBe('USSD à composer');
    expect(ROLE_LABELS.admin).toBe('Administrateur');
    expect(SCOPE_LABELS.daily).toBe('Journalier');
    expect(SEVERITY_LABELS.critical).toBe('Critique');
    expect(ALERT_TYPE_LABELS.high_amount).toBe('Montant élevé');
  });

  it('construit les badges de statut et de sévérité', () => {
    const status = statusBadge('success');
    expect(status.type).toBe('span');
    expect(status.props.className).toBe('badge badge-success');
    expect(status.props.children).toBe('Réussi');
    expect(statusBadge('inconnu').props.children).toBe('inconnu');

    const severity = severityBadge('high');
    expect(severity.props.className).toBe('badge sev-high');
    expect(severity.props.children).toBe('Élevée');
  });

  it('met en forme les messages d’erreur avec leurs détails', () => {
    expect(errorMessage(null)).toBe('');
    expect(errorMessage(new Error('Boom'))).toBe('Boom');
    const err = new Error('Validation');
    err.details = [{ path: 'phone', message: 'invalide' }, { message: 'requis' }];
    expect(errorMessage(err)).toBe('Validation : phone — invalide; requis');
  });
});
