import PDFDocument from 'pdfkit';
import { formatAriary } from '../utils/money.js';

const STATUS_LABELS = {
  pending: 'En attente',
  processing: 'En cours',
  success: 'Réussi',
  failed: 'Échoué',
  cancelled: 'Annulé',
  ussd_pending: 'Code USSD à composer',
};

function fmtDate(value) {
  if (!value) return '-';
  return new Date(value).toLocaleString('fr-FR', { timeZone: 'Indian/Antananarivo' });
}

export function buildReceiptPdf(tx, operator) {
  const doc = new PDFDocument({ size: 'A6', margin: 28 });
  doc.fontSize(16).text('ScanMoney', { align: 'center' });
  doc.fontSize(9).fillColor('#555555').text('Reçu numérique de retrait Mobile Money', { align: 'center' });
  doc.moveDown();
  doc.fillColor('#000000').fontSize(11);
  doc.text(`Référence : ${tx.reference}`);
  doc.text(`Date : ${fmtDate(tx.createdAt || tx.created_at)}`);
  doc.text(`Opérateur : ${operator ? operator.service_name : tx.operatorCode || tx.operator_code}`);
  doc.text(`Numéro : ${tx.clientPhone || tx.client_phone}`);
  doc.moveDown(0.5);
  doc.fontSize(12).text(`Montant : ${formatAriary(tx.amount)}`);
  doc.text(`Frais : ${formatAriary(tx.fee)}`);
  doc.font('Helvetica-Bold').text(`Total débité : ${formatAriary(tx.total)}`);
  doc.font('Helvetica').moveDown(0.5);
  doc.text(`Statut : ${STATUS_LABELS[tx.status] || tx.status}`);
  if (tx.providerRef || tx.provider_ref) doc.text(`Réf. opérateur : ${tx.providerRef || tx.provider_ref}`);
  if (tx.failureMessage || tx.failure_message) {
    doc.fillColor('#B00020').text(`Motif : ${tx.failureMessage || tx.failure_message}`);
    doc.fillColor('#000000');
  }
  doc.moveDown();
  doc.fontSize(8).fillColor('#555555')
    .text('Conservez ce reçu. Toute réclamation doit mentionner la référence unique de transaction.', { align: 'center' });
  doc.end();
  return doc;
}

export function buildHistoryPdf(transactions, user, operatorsByCode) {
  const doc = new PDFDocument({ size: 'A4', margin: 36 });
  doc.fontSize(18).text('ScanMoney — Historique des opérations');
  doc.fontSize(10).fillColor('#555555').text(`Titulaire : ${user.full_name} (${user.phone}) — rôle : ${user.role}`);
  doc.text(`Édité le : ${fmtDate(new Date())}`);
  doc.moveDown();
  doc.fillColor('#000000').fontSize(9);
  const headers = ['Date', 'Référence', 'Opérateur', 'Téléphone', 'Montant', 'Frais', 'Total', 'Statut'];
  const colX = [36, 105, 205, 260, 345, 410, 460, 515];
  let y = doc.y;
  headers.forEach((h, i) => doc.font('Helvetica-Bold').text(h, colX[i], y));
  doc.moveDown(0.4);
  doc.font('Helvetica');
  y = doc.y;
  for (const tx of transactions) {
    if (y > 770) {
      doc.addPage();
      y = 36;
    }
    const op = operatorsByCode[tx.operatorCode]?.service_name || tx.operatorCode;
    const line = [
      fmtDate(tx.createdAt).slice(0, 16),
      tx.reference,
      op,
      tx.clientPhone,
      String(tx.amount),
      String(tx.fee),
      String(tx.total),
      STATUS_LABELS[tx.status] || tx.status,
    ];
    line.forEach((v, i) => {
      doc.fontSize(7.5).text(String(v), colX[i], y, { width: colX[i + 1] ? colX[i + 1] - colX[i] - 2 : 50 });
    });
    y += 16;
    if (y > 780) {
      doc.addPage();
      y = 36;
    }
  }
  if (transactions.length === 0) doc.text('Aucune opération sur la période.');
  doc.end();
  return doc;
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[";\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildHistoryCsv(transactions, operatorsByCode) {
  const header = ['reference', 'date', 'telephone', 'operateur', 'montant_ar', 'frais_ar', 'total_ar', 'statut', 'reference_operateur'];
  const lines = [header.join(';')];
  for (const tx of transactions) {
    const row = [
      tx.reference,
      new Date(tx.createdAt).toISOString(),
      tx.clientPhone,
      operatorsByCode[tx.operatorCode]?.service_name || tx.operatorCode,
      tx.amount,
      tx.fee,
      tx.total,
      tx.status,
      tx.providerRef || '',
    ];
    lines.push(row.map(csvEscape).join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export { STATUS_LABELS };
