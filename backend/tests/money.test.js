import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFee } from '../src/utils/money.js';

const tiers = [
  { min_amount: 0, max_amount: 10000, fixed_fee: 200, percent: 1 },
  { min_amount: 10001, max_amount: 100000, fixed_fee: 500, percent: 0.8 },
  { min_amount: 100001, max_amount: 500000, fixed_fee: 1000, percent: 0.5 },
];

test('calcule les frais par tranche et arrondit aux 100 Ar supérieurs', () => {
  assert.equal(computeFee(tiers, 1000), 300); // 200 + 10 = 210 -> 300
  assert.equal(computeFee(tiers, 5000), 300); // 200 + 50 = 250 -> 300
  assert.equal(computeFee(tiers, 50000), 900); // 500 + 400 = 900
  assert.equal(computeFee(tiers, 200000), 2000); // 1000 + 1000
});

test('refuse un montant hors barème', () => {
  assert.throws(() => computeFee(tiers, 500001), /hors barème/);
  assert.throws(() => computeFee([], 1000), /Aucun barème/);
});
