import 'package:flutter_test/flutter_test.dart';
import 'package:scanmoney_mobile/models.dart';

void main() {
  test('AppUser sérialise et désérialise', () {
    final user = AppUser.fromJson({
      'id': 'u1',
      'phone': '+261340000001',
      'fullName': 'Client Démo',
      'role': 'client',
      'status': 'active',
      'biometricEnabled': true,
    });
    expect(user.fullName, 'Client Démo');
    expect(user.biometricEnabled, isTrue);
    expect(user.toJson()['phone'], '+261340000001');

    final defaults = AppUser.fromJson({'id': 'u2', 'phone': '+261320000001'});
    expect(defaults.fullName, '');
    expect(defaults.role, 'client');
    expect(defaults.status, 'active');
    expect(defaults.biometricEnabled, isFalse);
  });

  test('OperatorInfo gère les valeurs par défaut', () {
    final op = OperatorInfo.fromJson({
      'code': 'orange',
      'name': 'Orange',
      'serviceName': 'Orange Money',
      'prefixes': ['32', '37'],
      'mode': 'local',
    });
    expect(op.prefixes, ['32', '37']);
    expect(op.mode, 'local');

    final fallback = OperatorInfo.fromJson({'code': 'airtel'});
    expect(fallback.name, 'airtel');
    expect(fallback.serviceName, 'airtel');
    expect(fallback.prefixes, isEmpty);
    expect(fallback.mode, 'mock');
  });

  test('TransactionInfo expose les statuts terminaux et les événements', () {
    final tx = TransactionInfo.fromJson({
      'id': 'tx1',
      'reference': 'SM-20260101-ABCDEF',
      'clientPhone': '+261341234567',
      'operatorCode': 'orange',
      'amount': 10000,
      'fee': 300,
      'total': 10300,
      'status': 'success',
      'events': [
        {'id': 1, 'status': 'pending', 'message': 'Créée'},
        {'id': 2, 'status': 'success', 'message': 'OK', 'createdAt': '2026-01-01T10:00:00Z'},
      ],
    });
    expect(tx.isTerminal, isTrue);
    expect(tx.isActive, isFalse);
    expect(tx.events, hasLength(2));
    expect(tx.events.last.status, 'success');

    final active = TransactionInfo.fromJson({
      'id': 'tx2',
      'reference': 'SM-2',
      'amount': 5000,
      'total': 5150,
      'status': 'processing',
    });
    expect(active.isActive, isTrue);
    expect(active.fee, 0);
    expect(active.events, isEmpty);
  });

  test('QuoteInfo, FavoriteInfo et NotificationInfo parsent les réponses', () {
    final quote = QuoteInfo.fromJson({
      'operatorCode': 'orange',
      'operatorName': 'Orange Money',
      'amount': 10000,
      'fee': 300,
      'total': 10300,
      'limits': {'transaction': 2000000, 'daily': 5000000},
    });
    expect(quote.operatorName, 'Orange Money');
    expect(quote.limits['daily'], 5000000);

    final fav = FavoriteInfo.fromJson({
      'id': 'f1',
      'label': 'Alice',
      'phone': '+261341234567',
      'operatorCode': 'orange',
    });
    expect(fav.label, 'Alice');
    expect(fav.operatorCode, 'orange');

    final notif = NotificationInfo.fromJson({
      'id': 'n1',
      'transactionId': 'tx1',
      'channel': 'push',
      'title': 'Retrait réussi',
      'body': '10 300 Ar',
    });
    expect(notif.channel, 'push');
    expect(notif.transactionId, 'tx1');
  });
}
