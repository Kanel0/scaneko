import 'package:flutter_test/flutter_test.dart';
import 'package:scanmoney_mobile/phone_utils.dart';

void main() {
  group('PhoneUtils.normalize', () {
    test('normalise les formats malgaches courants vers +261', () {
      expect(PhoneUtils.normalize('034 12 345 67'), '+261341234567');
      expect(PhoneUtils.normalize('+261 32 12 345 67'), '+261321234567');
      expect(PhoneUtils.normalize('261 33 12 345 67'), '+261331234567');
      expect(PhoneUtils.normalize('00261 37 98 765 43'), '+261379876543');
      expect(PhoneUtils.normalize('38 12 345 67'), '+261381234567');
      expect(PhoneUtils.normalize('034.12.345.67'), '+261341234567');
      expect(PhoneUtils.normalize('034-12-345-67'), '+261341234567');
      expect(PhoneUtils.normalize('034\u00A012\u00A0345\u00A067'), '+261341234567');
    });

    test('refuse les numéros invalides', () {
      expect(PhoneUtils.normalize('0412345678'), isNull);
      expect(PhoneUtils.normalize('034 12 345 6'), isNull);
      expect(PhoneUtils.normalize('+261 34 12 345 678'), isNull);
      expect(PhoneUtils.normalize('abc'), isNull);
      expect(PhoneUtils.normalize(''), isNull);
      expect(PhoneUtils.normalize(null), isNull);
    });
  });

  group('PhoneUtils.formatDisplay et local', () {
    test('formate pour l’affichage local', () {
      expect(PhoneUtils.formatDisplay('+261341234567'), '034 12 345 67');
      expect(PhoneUtils.formatDisplay('0341234567'), '034 12 345 67');
      expect(PhoneUtils.formatDisplay('invalide'), 'invalide');
      expect(PhoneUtils.formatDisplay(null), '');
    });

    test('retourne le numéro local pour USSD', () {
      expect(PhoneUtils.local('+261341234567'), '0341234567');
      expect(PhoneUtils.local('+261321234567'), '0321234567');
      expect(PhoneUtils.local('invalide'), isNull);
    });
  });

  group('PhoneUtils.extractNumbers', () {
    test('extrait et déduplique les numéros d’un texte OCR', () {
      final numbers = PhoneUtils.extractNumbers(
        'Client: 034 12 345 67 / +261 37 98 765 43 / 0341234567',
      );
      expect(numbers, containsAll(['+261341234567', '+261379876543']));
      expect(numbers.where((n) => n == '+261341234567').length, 1);
    });

    test('retourne une liste vide sans numéro', () {
      expect(PhoneUtils.extractNumbers(null), isEmpty);
      expect(PhoneUtils.extractNumbers(''), isEmpty);
      expect(PhoneUtils.extractNumbers('aucun numéro ici'), isEmpty);
      expect(PhoneUtils.extractFirst('rien'), isNull);
      expect(PhoneUtils.extractFirst('032 12 345 67'), '+261321234567');
    });
  });

  group('PhoneUtils.parseScan', () {
    test('lit un code USSD de retrait encodé dans un QR', () {
      final parsed = PhoneUtils.parseScan('%23144%2A1%2A0341234567%2A50000%23');
      expect(parsed.phone, '+261341234567');
      expect(parsed.operatorCode, 'orange');
      expect(parsed.amount, 50000);
    });

    test('détecte les opérateurs par mot-clé ou code USSD', () {
      expect(PhoneUtils.parseScan('Orange Money 034 12 345 67').operatorCode, 'orange');
      expect(PhoneUtils.parseScan('Airtel Money 033 12 345 67').operatorCode, 'airtel');
      expect(PhoneUtils.parseScan('MVola 034 12 345 67').operatorCode, 'telma');
      expect(PhoneUtils.parseScan('Yas 038 12 345 67').operatorCode, 'telma');
      expect(PhoneUtils.parseScan('#436*1*0331234567*10000#').operatorCode, 'airtel');
      expect(PhoneUtils.parseScan('*111*1*0341234567*20000#').operatorCode, 'telma');
    });

    test('lit le montant depuis les mots montant ou vola', () {
      expect(PhoneUtils.parseScan('Orange 034 12 345 67 montant 25 000 Ar').amount, 25000);
      expect(PhoneUtils.parseScan('Airtel 0331234567 vola 50 000').amount, 50000);
      expect(PhoneUtils.parseScan('Orange 034 12 345 67 vola 50').amount, isNull);
      expect(PhoneUtils.parseScan('034 12 345 67').amount, isNull);
    });

    test('gère les textes vides ou sans numéro', () {
      expect(PhoneUtils.parseScan(null).hasPhone, isFalse);
      expect(PhoneUtils.parseScan('   ').hasPhone, isFalse);
      expect(PhoneUtils.parseScan('bonjour').hasPhone, isFalse);
    });
  });

  group('PhoneUtils.parseScratch', () {
    test('lit un code de recharge écrit après un mot-clé', () {
      final card = PhoneUtils.parseScratch('Orange code de recharge 1234567890123456');
      expect(card.operatorCode, 'orange');
      expect(card.code, '1234567890123456');
      expect(card.ussd, isNull);
    });

    test('lit un code USSD complet de recharge', () {
      final card = PhoneUtils.parseScratch('*144*123456789012#');
      expect(card.operatorCode, 'orange');
      expect(card.code, '123456789012');
      expect(card.ussd, '*144*123456789012#');
      expect(card.hasCode, isTrue);
    });

    test('détecte Airtel et Yas', () {
      final airtel = PhoneUtils.parseScratch('Airtel recharge 987654321098');
      expect(airtel.operatorCode, 'airtel');
      expect(airtel.code, '987654321098');

      final yas = PhoneUtils.parseScratch('Yas karatra 1234 5678 9012');
      expect(yas.operatorCode, 'telma');
      expect(yas.code, '123456789012');
    });

    test('ne confond pas un numéro de téléphone avec un code', () {
      expect(PhoneUtils.parseScratch('034 12 345 67').hasCode, isFalse);
      expect(PhoneUtils.parseScratch(null).hasCode, isFalse);
      expect(PhoneUtils.parseScratch('').hasCode, isFalse);
      expect(PhoneUtils.parseScratch('aucun code').hasCode, isFalse);
    });
  });

  group('PhoneUtils.detectOperatorCode et ariary', () {
    test('détecte par préfixe selon la liste fournie', () {
      expect(PhoneUtils.detectOperatorCode('+261321234567', ['32', '37']), '32');
      expect(PhoneUtils.detectOperatorCode('+261341234567', ['33']), isNull);
      expect(PhoneUtils.detectOperatorCode('invalide', ['32']), isNull);
    });

    test('formate le montant en Ariary', () {
      expect(PhoneUtils.ariary(0), '0 Ar');
      expect(PhoneUtils.ariary(100), '100 Ar');
      expect(PhoneUtils.ariary(1000), '1 000 Ar');
      expect(PhoneUtils.ariary(12500), '12 500 Ar');
      expect(PhoneUtils.ariary(1234567), '1 234 567 Ar');
    });
  });
}
