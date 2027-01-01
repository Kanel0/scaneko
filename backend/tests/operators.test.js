import test from 'node:test';
import assert from 'node:assert/strict';
import { mockOutcome, mockAdapter } from '../src/services/operators/mock.js';
import { ussdAdapter } from '../src/services/operators/ussd.js';
import { getOperatorAdapter } from '../src/services/operators/index.js';

test('simulateur mock : succès, solde insuffisant, timeout', () => {
  assert.equal(mockOutcome({ amount: 5000 }).status, 'success');
  const insufficient = mockOutcome({ amount: 5013 });
  assert.equal(insufficient.status, 'failed');
  assert.equal(insufficient.failureCode, 'INSUFFICIENT_BALANCE');
  const timeout = mockOutcome({ amount: 5099 });
  assert.equal(timeout.failureCode, 'PROVIDER_TIMEOUT');
});

test('mockAdapter initie et rejette un numéro invalide', async () => {
  const ok = await mockAdapter.initiate({ reference: 'SM-TEST', phone: '+261341234567', amount: 10000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.providerRef, 'MOCK-SM-TEST');
  const bad = await mockAdapter.initiate({ reference: 'SM-TEST', phone: '123', amount: 10000 });
  assert.equal(bad.ok, false);
  assert.equal(bad.failureCode, 'INVALID_NUMBER');
});

test('adaptateur USSD construit le code avec numéro local et montant', async () => {
  const res = await ussdAdapter.initiate({
    operator: { ussd_template: '#144*1*{local_phone}*{amount}#' },
    reference: 'SM-USSD',
    phone: '+261341234567',
    amount: 25000,
  });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'ussd_pending');
  assert.equal(res.ussdCode, '#144*1*0341234567*25000#');
  assert.equal(res.providerRef, 'USSD-SM-USSD');
});

test('sélection de l’adaptateur selon le mode opérateur', () => {
  assert.equal(getOperatorAdapter({ mode: 'mock' }).mode, 'mock');
  assert.equal(getOperatorAdapter({ mode: 'ussd' }).mode, 'ussd');
  assert.equal(getOperatorAdapter({ mode: 'api' }).mode, 'api');
});
