const ACTIVE_STATUSES = ['pending', 'processing', 'success', 'ussd_pending'];

/**
 * Détection de fraude simple et paramétrable :
 *  - vélocité : >= 5 tentatives sur 10 minutes
 *  - appareils multiples sur 30 jours
 *  - montant élevé (>= 1 000 000 Ar)
 *  - échecs répétés (>= 3 échecs sur 24 h)
 * Les alertes sont créées sans bloquer la transaction (les plafonds bloquent).
 */
export async function evaluateFraud(client, { user, transaction, deviceId = null }) {
  const alerts = [];
  const push = (alertType, severity, details) => alerts.push({ alertType, severity, details });

  const velocity = await client.query(
    `SELECT COUNT(*)::int AS count FROM transactions
     WHERE user_id = $1 AND created_at > now() - interval '10 minutes'
       AND status NOT IN ('cancelled')`,
    [user.id]
  );
  if (velocity.rows[0].count >= 5) {
    push('velocity', 'high', { transactionsLast10Min: velocity.rows[0].count });
  }

  if (deviceId) {
    const devices = await client.query(
      `SELECT DISTINCT device_id FROM transactions
       WHERE user_id = $1 AND device_id IS NOT NULL AND device_id <> $2
         AND id <> $3 AND created_at > now() - interval '30 days'
       LIMIT 5`,
      [user.id, deviceId, transaction.id]
    );
    if (devices.rows.length > 0) {
      push('multiple_devices', 'high', { previousDevices: devices.rows.map((r) => r.device_id) });
    }
  }

  if (Number(transaction.amount) >= 1_000_000) {
    push('high_amount', 'medium', { amount: Number(transaction.amount) });
  }

  const failures = await client.query(
    `SELECT COUNT(*)::int AS count FROM transactions
     WHERE user_id = $1 AND status = 'failed' AND created_at > now() - interval '24 hours'`,
    [user.id]
  );
  if (failures.rows[0].count >= 3) {
    push('repeated_failures', 'medium', { failuresLast24h: failures.rows[0].count });
  }

  if (transaction.metadata?.manualOverride) {
    push('operator_prefix_mismatch', 'low', {
      phonePrefixOperator: transaction.metadata.detectedOperatorCode,
      selectedOperator: transaction.operator_code,
    });
  }

  const inserted = [];
  for (const alert of alerts) {
    const { rows } = await client.query(
      `INSERT INTO fraud_alerts (user_id, transaction_id, alert_type, severity, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING *`,
      [user.id, transaction.id, alert.alertType, alert.severity, JSON.stringify(alert.details)]
    );
    inserted.push(rows[0]);
  }
  return inserted;
}

export { ACTIVE_STATUSES };
