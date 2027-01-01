import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import app from '../src/app.js';
import { pool, closePool } from '../src/db.js';

const RUN_DB = process.env.RUN_DB_TESTS === '1';
const dbTest = RUN_DB ? test : test.skip;

process.env.RATE_LIMIT_DISABLED = 'true';
process.env.MOCK_RESOLVE_DELAY_MS = '60';

const rand = crypto.randomBytes(4).toString('hex');
const testPhone = `+26134${String(Math.floor(1000000 + Math.random() * 9000000))}`;
const testPin = '2580';
let testUserId = null;
let adminToken = null;
let userToken = null;
let statementRef = null;

async function waitForFinalStatus(token, id, expectedStatuses, timeoutMs = 5000) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeoutMs) {
    const res = await request(app).get(`/api/withdrawals/${id}`).set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    last = res.body.transaction;
    if (expectedStatuses.includes(last.status)) return last;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Statut final non atteint, dernier statut: ${last?.status}`);
}

dbTest('parcours complet API : inscription, PIN, retrait, idempotence, USSD, admin, rapprochement', async () => {
  try {
    const health = await request(app).get('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    // --- Inscription + OTP ---
    const register = await request(app).post('/api/auth/register').send({ phone: testPhone, fullName: 'Test Intégration' });
    assert.equal(register.status, 201, JSON.stringify(register.body));
    assert.match(register.body.devCode, /^\d{6}$/);
    assert.equal(register.body.phone, testPhone);

    const wrongOtpCode = register.body.devCode === '000000' ? '111111' : '000000';
    const wrongOtp = await request(app).post('/api/auth/verify-otp').send({ phone: testPhone, code: wrongOtpCode });
    assert.equal(wrongOtp.status, 400);
    assert.equal(wrongOtp.body.error.code, 'INVALID_OTP');

    const verify = await request(app).post('/api/auth/verify-otp').send({ phone: testPhone, code: register.body.devCode });
    assert.equal(verify.status, 200);
    assert.equal(verify.body.needsPin, true);
    assert.ok(verify.body.onboardingToken);
    const onboardingToken = verify.body.onboardingToken;

    const weakPin = await request(app)
      .post('/api/auth/set-pin')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ pin: '1234', pinConfirm: '1234' });
    assert.equal(weakPin.status, 400);
    assert.equal(weakPin.body.error.code, 'WEAK_PIN');

    const setPin = await request(app)
      .post('/api/auth/set-pin')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ pin: testPin, pinConfirm: testPin });
    assert.equal(setPin.status, 201, JSON.stringify(setPin.body));
    assert.ok(setPin.body.accessToken);
    assert.ok(setPin.body.refreshToken);
    testUserId = setPin.body.user.id;

    // --- Verrouillage après 3 PIN erronés ---
    for (let i = 1; i <= 2; i += 1) {
      const bad = await request(app).post('/api/auth/login').send({ phone: testPhone, pin: '0000' });
      assert.equal(bad.status, 401);
      assert.equal(bad.body.error.code, 'WRONG_PIN');
      assert.equal(bad.body.error.details.remainingAttempts, 3 - i);
    }
    const thirdBad = await request(app).post('/api/auth/login').send({ phone: testPhone, pin: '0000' });
    assert.equal(thirdBad.status, 423);
    assert.equal(thirdBad.body.error.code, 'PIN_LOCKED');
    const lockedLogin = await request(app).post('/api/auth/login').send({ phone: testPhone, pin: testPin });
    assert.equal(lockedLogin.status, 423);
    assert.equal(lockedLogin.body.error.code, 'ACCOUNT_LOCKED');

    // --- Déverrouillage par l'admin ---
    const adminLogin = await request(app).post('/api/auth/login').send({ phone: '+261320000001', pin: '123456' });
    assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.body));
    adminToken = adminLogin.body.accessToken;
    const users = await request(app).get(`/api/admin/users?search=${encodeURIComponent(testPhone)}`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(users.status, 200);
    assert.ok(users.body.items.some((u) => u.id === testUserId));
    const unlock = await request(app).patch(`/api/admin/users/${testUserId}`).set('Authorization', `Bearer ${adminToken}`).send({ unlock: true });
    assert.equal(unlock.status, 200);
    assert.equal(unlock.body.user.pinAttempts, 0);

    const login = await request(app).post('/api/auth/login').send({ phone: testPhone, pin: testPin, deviceId: 'device-test-1' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    userToken = login.body.accessToken;
    const refreshToken = login.body.refreshToken;
    const auth = (req) => req.set('Authorization', `Bearer ${userToken}`);

    // Refresh token + rotation
    const refresh = await request(app).post('/api/auth/refresh').send({ refreshToken });
    assert.equal(refresh.status, 200);
    assert.ok(refresh.body.accessToken);
    userToken = refresh.body.accessToken;
    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken });
    assert.equal(reuse.status, 401, 'ancien refresh token doit être révoqué');

    await request(app).patch('/api/auth/me').set('Authorization', `Bearer ${userToken}`).send({ biometricEnabled: true }).expect(200);

    // --- Détection opérateur ---
    const detect = await request(app).post('/api/operators/detect').send({ phone: '034 12 345 67' });
    assert.equal(detect.status, 200);
    assert.equal(detect.body.phone, '+261341234567');
    assert.equal(detect.body.operator.code, 'telma');
    assert.equal(detect.body.localPhone, '0341234567');
    await request(app).post('/api/operators/detect').send({ phone: '031 00 000 00' }).expect(400);

    // --- Devis de frais ---
    const quoteRes = await auth(request(app).post('/api/withdrawals/quote')).send({ operatorCode: 'telma', amount: 50000 });
    assert.equal(quoteRes.status, 200);
    const quote = quoteRes.body.quote;
    assert.equal(quote.amount, 50000);
    assert.ok(quote.fee > 0);
    assert.equal(quote.total, 50000 + quote.fee);
    assert.equal(quoteRes.body.limits.transaction, 2000000);

    // --- PIN erroné puis retrait (mock succès) ---
    const key1 = `test-key-${rand}-1`;
    const wrongPinWithdraw = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', key1)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 50000, pin: '0000' });
    assert.equal(wrongPinWithdraw.status, 401);
    assert.equal(wrongPinWithdraw.body.error.code, 'WRONG_PIN');

    const created = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', key1)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 50000, pin: testPin });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const tx1 = created.body.transaction;
    assert.equal(created.body.replayed, false);
    assert.equal(tx1.amount, 50000);
    assert.equal(tx1.fee, quote.fee);
    assert.equal(tx1.total, quote.total);
    assert.ok(['pending', 'processing'].includes(tx1.status));
    assert.ok(tx1.providerRef);

    // Double soumission : même clé -> même transaction, pas de doublon
    const replay = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', key1)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 50000, pin: testPin });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.transaction.id, tx1.id);
    const historyAfterReplay = await auth(request(app).get('/api/withdrawals?limit=50'));
    assert.equal(historyAfterReplay.body.items.filter((t) => t.reference === tx1.reference).length, 1);

    const final1 = await waitForFinalStatus(userToken, tx1.id, ['success']);
    assert.ok(final1.completedAt);
    assert.ok(final1.events.some((e) => e.status === 'success'));

    const receipt = await auth(request(app).get(`/api/withdrawals/${tx1.id}/receipt`));
    assert.equal(receipt.status, 200);
    assert.equal(receipt.body.receipt.reference, tx1.reference);
    assert.equal(receipt.body.receipt.statusLabel, 'Réussi');
    const receiptPdf = await auth(request(app).get(`/api/withdrawals/${tx1.id}/receipt.pdf`));
    assert.equal(receiptPdf.status, 200);
    assert.match(receiptPdf.headers['content-type'], /application\/pdf/);

    const notifications = await auth(request(app).get('/api/notifications'));
    assert.equal(notifications.status, 200);
    const channels = new Set(notifications.body.notifications.map((n) => n.channel));
    assert.ok(channels.has('sms') && channels.has('push'));

    // --- Échec simulé : solde insuffisant ---
    const failCreate = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', `test-key-${rand}-fail`)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 5013, pin: testPin });
    assert.equal(failCreate.status, 201);
    const failed = await waitForFinalStatus(userToken, failCreate.body.transaction.id, ['failed']);
    assert.equal(failed.failureCode, 'INSUFFICIENT_BALANCE');

    // --- Plafond par opération ---
    await request(app).put('/api/admin/limits').set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'client', scope: 'transaction', maxAmount: 100000 }).expect(200);
    const overLimit = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', `test-key-${rand}-limit`)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 150000, pin: testPin });
    assert.equal(overLimit.status, 400);
    assert.equal(overLimit.body.error.code, 'LIMIT_EXCEEDED');
    assert.equal(overLimit.body.error.details.scope, 'transaction');
    await request(app).put('/api/admin/limits').set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'client', scope: 'transaction', maxAmount: 2000000 }).expect(200);

    // Annulation
    const cancelCreate = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', `test-key-${rand}-cancel`)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 12000, pin: testPin });
    assert.equal(cancelCreate.status, 201);
    const cancel = await auth(request(app).post(`/api/withdrawals/${cancelCreate.body.transaction.id}/cancel`));
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    assert.equal(cancel.body.transaction.status, 'cancelled');
    await new Promise((r) => setTimeout(r, 150));
    const canceledCheck = await auth(request(app).get(`/api/withdrawals/${cancelCreate.body.transaction.id}`));
    assert.equal(canceledCheck.body.transaction.status, 'cancelled', 'le timer mock ne doit pas écraser une annulation');

    // --- Mode USSD ---
    await request(app).patch('/api/admin/operators/telma').set('Authorization', `Bearer ${adminToken}`).send({ mode: 'ussd' }).expect(200);
    const ussdCreate = await auth(request(app).post('/api/withdrawals'))
      .set('Idempotency-Key', `test-key-${rand}-ussd`)
      .send({ phone: testPhone, operatorCode: 'telma', amount: 20000, pin: testPin });
    assert.equal(ussdCreate.status, 201, JSON.stringify(ussdCreate.body));
    assert.equal(ussdCreate.body.transaction.status, 'ussd_pending');
    assert.ok(ussdCreate.body.transaction.ussdCode.includes('20000'));
    assert.ok(ussdCreate.body.transaction.ussdCode.includes('034'));
    const confirm = await auth(request(app).post(`/api/withdrawals/${ussdCreate.body.transaction.id}/confirm-ussd`)).send({ confirmed: true });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.transaction.status, 'success');
    await request(app).patch('/api/admin/operators/telma').set('Authorization', `Bearer ${adminToken}`).send({ mode: 'mock' }).expect(200);

    // --- Webhook signé ---
    const webhookBody = JSON.stringify({ providerRef: tx1.providerRef, status: 'success', message: 'rappel' });
    const badWebhook = await request(app).post('/api/webhooks/operators/telma')
      .set('Content-Type', 'application/json').set('X-Signature', 'invalid').send(webhookBody);
    assert.equal(badWebhook.status, 401);
    const goodSig = crypto.createHmac('sha256', process.env.OPERATOR_WEBHOOK_SECRET).update(webhookBody).digest('hex');
    const goodWebhook = await request(app).post('/api/webhooks/operators/telma')
      .set('Content-Type', 'application/json').set('X-Signature', goodSig).send(webhookBody);
    assert.equal(goodWebhook.status, 200, JSON.stringify(goodWebhook.body));
    assert.equal(goodWebhook.body.changed, false, 'transaction déjà terminale : pas de double effet');

    // --- Favoris ---
    const fav = await auth(request(app).post('/api/favorites')).send({ label: 'Moi', phone: testPhone });
    assert.equal(fav.status, 201);
    assert.equal(fav.body.favorite.operatorCode, 'telma');
    const favs = await auth(request(app).get('/api/favorites'));
    assert.equal(favs.body.favorites.length, 1);
    await auth(request(app).delete(`/api/favorites/${fav.body.favorite.id}`)).expect(204);
    const favsAfter = await auth(request(app).get('/api/favorites'));
    assert.equal(favsAfter.body.favorites.length, 0);

    // --- Historique, filtres et exports ---
    const failedList = await auth(request(app).get('/api/withdrawals?status=failed'));
    assert.equal(failedList.status, 200);
    assert.ok(failedList.body.items.every((t) => t.status === 'failed'));
    assert.ok(failedList.body.items.some((t) => t.reference === failed.reference));
    const csv = await auth(request(app).get('/api/withdrawals/export?format=csv'));
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.ok(csv.text.includes('reference;date;telephone'));
    assert.ok(csv.text.includes(tx1.reference));
    const pdf = await auth(request(app).get('/api/withdrawals/export?format=pdf'));
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers['content-type'], /application\/pdf/);

    // --- Back-office admin : tableau de bord, transactions, audit immuable ---
    const dashboard = await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.body.stats.usersTotal >= 4);
    const adminTx = await request(app).get(`/api/admin/transactions?search=${encodeURIComponent(tx1.reference)}`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminTx.status, 200);
    assert.equal(adminTx.body.items.length, 1);
    const audit = await request(app).get('/api/admin/audit?limit=10').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(audit.status, 200);
    assert.equal(audit.body.immutable, true);
    assert.ok(audit.body.items.length > 0);
    await assert.rejects(
      pool.query("UPDATE audit_logs SET action = 'tamper' WHERE id = (SELECT id FROM audit_logs LIMIT 1)"),
      /append-only/
    );

    // --- Rapprochement comptable ---
    statementRef = `TEST-STMT-${rand}`;
    const csvStatement = [
      'provider_ref,client_phone,amount,fee,status,settled_at',
      `${tx1.providerRef},${testPhone},50000,${tx1.fee},success,${new Date().toISOString()}`,
      `EXT-UNKNOWN-${rand},0341111111,5000,200,success,${new Date().toISOString()}`,
    ].join('\n');
    const importRes = await request(app).post('/api/admin/reconciliation/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ statementRef, operatorCode: 'telma', csv: csvStatement });
    assert.equal(importRes.status, 201, JSON.stringify(importRes.body));
    assert.equal(importRes.body.imported, 2);
    const report = await request(app).get(`/api/admin/reconciliation/report?statementRef=${statementRef}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(report.status, 200, JSON.stringify(report.body));
    assert.equal(report.body.summary.settlements, 2);
    assert.ok(report.body.summary.matched >= 1);
    assert.equal(report.body.summary.byType.missing_in_app, 1);
  } finally {
    try {
      if (statementRef) await pool.query('DELETE FROM provider_settlements WHERE statement_ref = $1', [statementRef]);
      await pool.query("UPDATE operators SET mode = 'mock' WHERE code = 'telma'");
      await pool.query("UPDATE limits SET max_amount = 2000000 WHERE role = 'client' AND scope = 'transaction'");
      if (testUserId) {
        await pool.query('DELETE FROM favorites WHERE user_id = $1', [testUserId]);
        await pool.query('DELETE FROM notifications WHERE user_id = $1', [testUserId]);
        await pool.query('DELETE FROM fraud_alerts WHERE user_id = $1', [testUserId]);
        await pool.query('DELETE FROM transactions WHERE user_id = $1', [testUserId]);
        await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1', [testUserId]);
        await pool.query('DELETE FROM users WHERE id = $1', [testUserId]);
      }
      await pool.query('DELETE FROM otp_codes WHERE phone = $1', [testPhone]);
    } catch (cleanupErr) {
      console.error('[test] nettoyage partiel échoué', cleanupErr.message);
    }
  }
});

after(async () => {
  if (RUN_DB) await closePool();
});
