import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidPinFormat, isWeakPin, generateOtp } from '../src/utils/pin.js';

test('valide le format PIN 4 ou 6 chiffres', () => {
  assert.equal(isValidPinFormat('1234'), true);
  assert.equal(isValidPinFormat('258369'), true);
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('12345'), false);
  assert.equal(isValidPinFormat('12ab'), false);
  assert.equal(isValidPinFormat(null), false);
});

test('refuse les PIN faibles', () => {
  assert.equal(isWeakPin('1111'), true);
  assert.equal(isWeakPin('123456'), true);
  assert.equal(isWeakPin('4321'), true);
  assert.equal(isWeakPin('2580'), false);
  assert.equal(isWeakPin('258369'), false);
});

test('génère un OTP à 6 chiffres', () => {
  for (let i = 0; i < 20; i += 1) {
    assert.match(generateOtp(), /^\d{6}$/);
  }
});
