import { formatAriary } from '../utils/money.js';

/**
 * Enregistre une notification (SMS + push). En MVP les passerelles sont simulées :
 * les SMS sont stockés dans l'outbox `notifications` et les push sont loggées.
 * On branche ici Firebase Cloud Messaging et une passerelle SMS en production.
 */
export async function sendNotification(db, { userId, transactionId = null, channel, title, body, target = null }) {
  await db.query(
    `INSERT INTO notifications (user_id, transaction_id, channel, title, body, target, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'sent')`,
    [userId, transactionId, channel, title, body, target]
  );
  if (channel === 'sms') {
    console.log(`[sms:mock] -> ${target || '?'} : ${body}`);
  } else {
    console.log(`[fcm:mock] -> user ${userId} : ${title} — ${body}`);
  }
}

const STATUS_TEXT = {
  processing: { title: 'Retrait en cours', body: (tx) => `Votre retrait de ${formatAriary(tx.amount)} (${tx.reference}) est en cours de traitement.` },
  success: { title: 'Retrait réussi', body: (tx) => `Retrait de ${formatAriary(tx.amount)} réussi. Référence ${tx.reference}.` },
  failed: { title: 'Retrait échoué', body: (tx) => `Votre retrait ${tx.reference} a échoué. ${tx.failure_message || tx.failureMessage || ''}`.trim() },
  cancelled: { title: 'Retrait annulé', body: (tx) => `Votre retrait ${tx.reference} a été annulé.` },
  ussd_pending: { title: 'Composez le code USSD', body: (tx) => `Composez le code USSD pour finaliser le retrait ${tx.reference} (${formatAriary(tx.amount)}).` },
};

export async function notifyStatusChange(db, tx, status) {
  const text = STATUS_TEXT[status];
  if (!text) return;
  const payload = { ...tx, amount: tx.amount, reference: tx.reference };
  const title = text.title;
  const body = text.body(payload);
  await sendNotification(db, {
    userId: tx.user_id || tx.userId,
    transactionId: tx.id,
    channel: 'sms',
    title,
    body,
    target: tx.client_phone || tx.clientPhone,
  });
  await sendNotification(db, {
    userId: tx.user_id || tx.userId,
    transactionId: tx.id,
    channel: 'push',
    title,
    body,
  });
}
