import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMalagasyPhone, extractPhoneNumbers, detectOperator, toLocalPhone, maskPhone,
} from '../src/utils/phone.js';

test('normalise les formats malgaches vers +261', () => {
  assert.equal(normalizeMalagasyPhone('034 12 345 67'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('+261 34 12 345 67'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('261 34 12 345 67'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('034-12-345-67'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('03412 345 67'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('00261341234567'), '+261341234567');
  assert.equal(normalizeMalagasyPhone('341234567'), '+261341234567');
});

test('rejette les numéros invalides', () => {
  assert.equal(normalizeMalagasyPhone('031 12 345 67'), null);
  assert.equal(normalizeMalagasyPhone('034 12 345 6'), null);
  assert.equal(normalizeMalagasyPhone('abc'), null);
  assert.equal(normalizeMalagasyPhone(''), null);
  assert.equal(normalizeMalagasyPhone(null), null);
});

test('extrait les numéros d’un texte OCR', () => {
  const text = 'Client: Rakoto\nNuméro 034 12 345 67 ou +261 33 11 222 33\nMerci';
  const found = extractPhoneNumbers(text);
  assert.deepEqual(found.sort(), ['+261331122233', '+261341234567']);
});

test('extrait un numéro collé et dédoublonne', () => {
  const found = extractPhoneNumbers('0341234567 et 034 12 345 67 et 037.00.111.22');
  assert.deepEqual(found.sort(), ['+261341234567', '+261370011122']);
});

test('détecte l’opérateur par préfixe', () => {
  const operators = [
    { code: 'orange', prefixes: ['32', '37'] },
    { code: 'airtel', prefixes: ['33'] },
    { code: 'telma', prefixes: ['34', '38'] },
  ];
  assert.equal(detectOperator('+261321234567', operators).code, 'orange');
  assert.equal(detectOperator('037 11 222 33', operators).code, 'orange');
  assert.equal(detectOperator('033 11 222 33', operators).code, 'airtel');
  assert.equal(detectOperator('034 12 345 67', operators).code, 'telma');
  assert.equal(detectOperator('038 12 345 67', operators).code, 'telma');
  assert.equal(detectOperator('+261341234567', [{ code: 'x', prefixes: ['38'] }]), null);
});

test('convertit en numéro local et masque', () => {
  assert.equal(toLocalPhone('+261341234567'), '0341234567');
  assert.equal(maskPhone('+261341234567'), '+26134****567');
});
