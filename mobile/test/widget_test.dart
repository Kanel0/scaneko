import 'package:flutter_test/flutter_test.dart';
import 'package:scanmoney_mobile/phone_utils.dart';

void main() {
  test('normalise les numéros malgaches', () {
    expect(PhoneUtils.normalize('034 12 345 67'), '+261341234567');
    expect(PhoneUtils.normalize('+261 32 12 345 67'), '+261321234567');
    expect(PhoneUtils.normalize('261 33 12 345 67'), '+261331234567');
    expect(PhoneUtils.normalize('0412345678'), isNull);
  });

  test('extrait les numéros d’un texte OCR', () {
    final numbers = PhoneUtils.extractNumbers('Client: 034 12 345 67 / +261 37 98 765 43');
    expect(numbers, contains('+261341234567'));
    expect(numbers, contains('+261379876543'));
  });

  test('formate le montant en Ariary', () {
    expect(PhoneUtils.ariary(12500), '12 500 Ar');
  });
}
