import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:scanmoney_mobile/api_client.dart';

Matcher throwsApiError(String code) => throwsA(
      isA<ApiException>().having((e) => e.code, 'code', code),
    );

Map<String, dynamic> seedTx(
  String id, {
  String status = 'success',
  String createdAt = '2026-01-01T10:00:00.000Z',
  int amount = 10000,
  String operatorCode = 'orange',
  int? fee,
  String? ussdCode,
  List<Map<String, dynamic>>? events,
}) {
  return {
    'id': id,
    'reference': 'SM-20260101-$id',
    'userId': 'local-client',
    'clientPhone': '+261341234567',
    'operatorCode': operatorCode,
    'amount': amount,
    'fee': fee ?? 300,
    'total': amount + (fee ?? 300),
    'status': status,
    'failureCode': null,
    'failureMessage': null,
    'ussdCode': ussdCode,
    'providerRef': 'LOCAL-$id',
    'createdAt': createdAt,
    'updatedAt': createdAt,
    'completedAt': null,
    'events': events ??
        [
          {'id': 1, 'status': 'pending', 'message': 'Créée', 'createdAt': createdAt},
        ],
  };
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late ApiClient client;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    client = ApiClient();
  });

  group('authentification locale', () {
    test('charge un profil client de démonstration', () async {
      final data = await client.me();
      final user = data['user'] as Map<String, dynamic>;
      expect(user['id'], 'local-client');
      expect(user['phone'], '+261340000001');
      expect(user['role'], 'client');
      final limits = data['limits'] as Map<String, dynamic>;
      expect(limits['transaction'], 2000000);
      expect(limits['daily'], 5000000);
      expect(limits['monthly'], 20000000);
    });

    test('connecte avec le PIN de démonstration et refuse un mauvais PIN', () async {
      final res = await client.login('+261340000001', '123456');
      expect(res['accessToken'], 'local');
      expect((res['user'] as Map)['fullName'], 'Client Démo');

      await expectLater(client.login('+261340000001', '000000'), throwsApiError('INVALID_PIN'));
    });

    test('modifie le profil et le PIN', () async {
      final updated = await client.patchMe(fullName: 'Alice', biometricEnabled: true);
      expect(updated.fullName, 'Alice');
      expect(updated.biometricEnabled, isTrue);
      final me = await client.me();
      expect((me['user'] as Map)['fullName'], 'Alice');

      await expectLater(client.changePin('000000', '654321'), throwsApiError('INVALID_PIN'));
      await expectLater(client.changePin('123456', '12345'), throwsApiError('INVALID_PIN_FORMAT'));
      await client.changePin('123456', '654321');

      await expectLater(client.login('+261340000001', '123456'), throwsApiError('INVALID_PIN'));
      final res = await client.login('+261340000001', '654321');
      expect((res['user'] as Map)['fullName'], 'Alice');

      final reopened = ApiClient();
      final again = await reopened.login('+261340000001', '654321');
      expect(again['accessToken'], 'local');
    });

    test('retourne une approbation biométrique locale et une déconnexion sans effet', () async {
      expect(await client.biometricApproval(), 'local-approval');
      await client.logout();
    });
  });

  group('opérateurs', () {
    test('retourne les trois opérateurs locaux', () async {
      final ops = await client.getOperators();
      expect(ops.map((o) => o.code), ['orange', 'airtel', 'telma']);
      expect(ops.map((o) => o.serviceName), ['Orange Money', 'Airtel Money', 'MVola']);
      expect(ops.first.prefixes, ['32', '37']);
      expect(ops.first.mode, 'local');
    });

    test('détecte l’opérateur à partir du préfixe', () async {
      final res = await client.detectOperator('034 12 345 67');
      expect(res['phone'], '+261341234567');
      expect(res['localPhone'], '0341234567');
      final op = res['operator'] as Map<String, dynamic>;
      expect(op['code'], 'telma');
      expect(res['needsManualSelection'], isFalse);

      await expectLater(client.detectOperator('0412345678'), throwsApiError('INVALID_NUMBER'));
    });
  });

  group('devis et frais', () {
    test('calcule les frais par tranche et par opérateur', () async {
      final orange1 = await client.quote('orange', 10000);
      expect(orange1.fee, 300);
      expect(orange1.total, 10300);
      expect(orange1.operatorName, 'Orange Money');
      expect(orange1.limits['transaction'], 2000000);

      final orange2 = await client.quote('orange', 10001);
      expect(orange2.fee, 600);
      expect(orange2.total, 10601);

      final airtel = await client.quote('airtel', 50000);
      expect(airtel.fee, 900);
      expect(airtel.total, 50900);

      final telma = await client.quote('telma', 500000);
      expect(telma.fee, 3500);
      expect(telma.total, 503500);
    });

    test('refuse un opérateur inconnu ou un montant hors limites', () async {
      await expectLater(client.quote('inconnu', 10000), throwsApiError('INVALID_OPERATOR'));
      await expectLater(client.quote('orange', 2000001), throwsApiError('AMOUNT_OUT_OF_RANGE'));
      await expectLater(client.quote('orange', 5000000), throwsApiError('AMOUNT_OUT_OF_RANGE'));
    });
  });

  group('retraits', () {
    test('crée un retrait réussi, le notifie et rejoue l’idempotence', () async {
      final res = await client.createWithdrawal(
        phone: '034 12 345 67',
        operatorCode: 'orange',
        amount: 10000,
        pin: '123456',
        idempotencyKey: 'key-1',
      );
      expect(res['replayed'], isFalse);
      final tx = res['transaction'] as Map<String, dynamic>;
      expect(tx['status'], 'success');
      expect(tx['fee'], 300);
      expect(tx['total'], 10300);
      expect(tx['clientPhone'], '+261341234567');
      expect((tx['reference'] as String).startsWith('SM-'), isTrue);
      expect(tx['providerRef'], 'LOCAL-${tx['reference']}');
      expect((tx['events'] as List), hasLength(2));

      final notifs = await client.getNotifications();
      expect(notifs, hasLength(1));
      expect(notifs.first.title, 'Retrait réussi');
      expect(notifs.first.transactionId, tx['id']);
      expect(notifs.first.body, contains('10 300 Ar'));
      expect(notifs.first.body, contains('034 12 345 67'));

      final replay = await client.createWithdrawal(
        phone: '032 12 345 67',
        operatorCode: 'airtel',
        amount: 50000,
        pin: '123456',
        idempotencyKey: 'key-1',
      );
      expect(replay['replayed'], isTrue);
      expect((replay['transaction'] as Map)['reference'], tx['reference']);
      final list = await client.listTransactions();
      expect(list['total'], 1);
    });

    test('simule les échecs de solde insuffisant et de délai opérateur', () async {
      final insufficient = await client.createWithdrawal(
        phone: '0341234567',
        operatorCode: 'orange',
        amount: 10013,
        pin: '123456',
        idempotencyKey: 'key-13',
      );
      final tx1 = insufficient['transaction'] as Map<String, dynamic>;
      expect(tx1['status'], 'failed');
      expect(tx1['failureCode'], 'INSUFFICIENT_BALANCE');
      expect(tx1['failureMessage'], 'Solde insuffisant');

      final timeout = await client.createWithdrawal(
        phone: '0331234567',
        operatorCode: 'airtel',
        amount: 10099,
        pin: '123456',
        idempotencyKey: 'key-99',
      );
      final tx2 = timeout['transaction'] as Map<String, dynamic>;
      expect(tx2['status'], 'failed');
      expect(tx2['failureCode'], 'PROVIDER_TIMEOUT');

      final notifs = await client.getNotifications();
      expect(notifs.map((n) => n.title), everyElement('Retrait échoué'));
    });

    test('valide le PIN, le numéro et l’opérateur', () async {
      await expectLater(
        client.createWithdrawal(
          phone: '0341234567',
          operatorCode: 'orange',
          amount: 10000,
          pin: '000000',
          idempotencyKey: 'k1',
        ),
        throwsApiError('INVALID_PIN'),
      );
      await expectLater(
        client.createWithdrawal(
          phone: '0412345678',
          operatorCode: 'orange',
          amount: 10000,
          pin: '123456',
          idempotencyKey: 'k2',
        ),
        throwsApiError('INVALID_NUMBER'),
      );
      await expectLater(
        client.createWithdrawal(
          phone: '0341234567',
          operatorCode: 'inconnu',
          amount: 10000,
          pin: '123456',
          idempotencyKey: 'k3',
        ),
        throwsApiError('INVALID_OPERATOR'),
      );
    });

    test('applique les plafonds par opération et journalier', () async {
      await expectLater(
        client.createWithdrawal(
          phone: '0341234567',
          operatorCode: 'orange',
          amount: 2000001,
          pin: '123456',
          idempotencyKey: 'too-big',
        ),
        throwsApiError('LIMIT_EXCEEDED'),
      );

      for (var i = 0; i < 2; i++) {
        await client.createWithdrawal(
          phone: '0341234567',
          operatorCode: 'orange',
          amount: 2000000,
          pin: '123456',
          idempotencyKey: 'daily-$i',
        );
      }
      await expectLater(
        client.createWithdrawal(
          phone: '0341234567',
          operatorCode: 'orange',
          amount: 1000001,
          pin: '123456',
          idempotencyKey: 'daily-over',
        ),
        throwsApiError('LIMIT_EXCEEDED'),
      );
      final list = await client.listTransactions();
      expect(list['total'], 2);
    });
  });

  group('historique et filtres', () {
    Future<void> createSampleTransactions() async {
      await client.createWithdrawal(
        phone: '0341234567',
        operatorCode: 'orange',
        amount: 5000,
        pin: '123456',
        idempotencyKey: 's1',
      );
      await client.createWithdrawal(
        phone: '0341234567',
        operatorCode: 'orange',
        amount: 10013,
        pin: '123456',
        idempotencyKey: 's2',
      );
      await client.createWithdrawal(
        phone: '0331234567',
        operatorCode: 'airtel',
        amount: 20000,
        pin: '123456',
        idempotencyKey: 's3',
      );
      await client.createWithdrawal(
        phone: '0341234567',
        operatorCode: 'telma',
        amount: 10099,
        pin: '123456',
        idempotencyKey: 's4',
      );
    }

    test('filtre par statut, opérateur, montant et date', () async {
      await createSampleTransactions();

      expect((await client.listTransactions(status: 'failed'))['total'], 2);
      expect((await client.listTransactions(operatorCode: 'orange'))['total'], 2);
      expect(
        (await client.listTransactions(minAmount: 10000, maxAmount: 15000))['total'],
        2,
      );
      expect((await client.listTransactions(minAmount: 15001))['total'], 1);

      final now = DateTime.now().toUtc();
      expect(
        (await client.listTransactions(
          dateFrom: now.subtract(const Duration(days: 1)).toIso8601String(),
          dateTo: now.add(const Duration(days: 1)).toIso8601String(),
        ))['total'],
        4,
      );
      expect(
        (await client.listTransactions(
          dateFrom: now.add(const Duration(days: 1)).toIso8601String(),
        ))['total'],
        0,
      );
    });

    test('pagine et trie du plus récent au plus ancien', () async {
      await createSampleTransactions();
      final page1 = await client.listTransactions(page: 1, limit: 2);
      expect(page1['total'], 4);
      expect(page1['items'], hasLength(2));
      expect(page1['limit'], 2);

      final page2 = await client.listTransactions(page: 2, limit: 2);
      expect(page2['items'], hasLength(2));

      final page3 = await client.listTransactions(page: 3, limit: 2);
      expect(page3['items'], isEmpty);

      final all = await client.listTransactions(limit: 1000);
      expect(all['limit'], 100);
      final items = (all['items'] as List).cast<Map<String, dynamic>>();
      for (var i = 1; i < items.length; i++) {
        expect(
          (items[i - 1]['createdAt'] as String).compareTo(items[i]['createdAt'] as String),
          greaterThanOrEqualTo(0),
        );
      }
    });

    test('exporte CSV et PDF l’historique', () async {
      await createSampleTransactions();
      final failed = await client.listTransactions(status: 'failed');
      final failedRef = (failed['items'] as List).first['reference'] as String;
      final success = await client.listTransactions(status: 'success');
      final successRef = (success['items'] as List).first['reference'] as String;

      final csvBytes = await client.exportHistory(format: 'csv');
      expect(csvBytes.sublist(0, 3), [0xEF, 0xBB, 0xBF]);
      final csv = utf8.decode(csvBytes);
      expect(csv, contains('reference,date,telephone,operateur,montant,frais,total,statut'));
      expect(csv, contains(failedRef));
      expect(csv, contains(successRef));
      expect(csv, contains('"+261341234567"'));

      final filteredCsv = utf8.decode(await client.exportHistory(format: 'csv', status: 'failed'));
      expect(filteredCsv, contains(failedRef));
      expect(filteredCsv, isNot(contains(successRef)));

      final pdf = await client.exportHistory(format: 'pdf');
      expect(pdf.length, greaterThan(100));
      expect(String.fromCharCodes(pdf.take(4)), '%PDF');

      final txId = (failed['items'] as List).first['id'] as String;
      final receipt = await client.receiptPdf(txId);
      expect(receipt.length, greaterThan(100));
      expect(String.fromCharCodes(receipt.take(4)), '%PDF');
    });
  });

  group('détail, annulation et USSD', () {
    setUp(() {
      SharedPreferences.setMockInitialValues({
        'scanmoney_db_v1': jsonEncode({
          'transactions': [
            seedTx('pending-1', status: 'pending'),
            seedTx('success-1', status: 'success'),
            seedTx('ussd-1', status: 'ussd_pending', ussdCode: '#144*1*0341234567*10000#'),
            seedTx('ussd-2', status: 'ussd_pending', ussdCode: '#144*1*0341234567*20000#'),
          ],
        }),
      });
      client = ApiClient();
    });

    test('retourne le détail ou une erreur 404', () async {
      final tx = await client.getTransaction('pending-1');
      expect(tx.reference, 'SM-20260101-pending-1');
      await expectLater(client.getTransaction('absent'), throwsApiError('TRANSACTION_NOT_FOUND'));
    });

    test('annule une transaction active et refuse les autres', () async {
      final cancelled = await client.cancelTransaction('pending-1');
      expect(cancelled.status, 'cancelled');
      expect(cancelled.completedAt, isNotNull);
      expect(cancelled.events.last.status, 'cancelled');
      expect(cancelled.events.last.id, 2);

      await expectLater(
        client.cancelTransaction('pending-1'),
        throwsApiError('CANNOT_CANCEL'),
      );
      await expectLater(
        client.cancelTransaction('success-1'),
        throwsApiError('CANNOT_CANCEL'),
      );
    });

    test('confirme ou infirme une transaction USSD', () async {
      final confirmed = await client.confirmUssd('ussd-1', true);
      expect(confirmed.status, 'success');
      expect(confirmed.events.last.status, 'success');
      expect(confirmed.events.last.id, 2);

      final declined = await client.confirmUssd('ussd-2', false);
      expect(declined.status, 'failed');
      expect(declined.failureCode, 'USSD_DECLINED');
      expect(declined.failureMessage, 'Retrait USSD non confirmé');
      expect(declined.events.last.status, 'failed');

      await expectLater(
        client.confirmUssd('success-1', true),
        throwsApiError('INVALID_STATE'),
      );
      await expectLater(
        client.confirmUssd('absent', true),
        throwsApiError('TRANSACTION_NOT_FOUND'),
      );
    });
  });

  group('favoris et notifications', () {
    test('ajoute, met à jour, trie et supprime les favoris', () async {
      final fav = await client.addFavorite('Zo', '034 12 345 67');
      expect(fav.label, 'Zo');
      expect(fav.phone, '+261341234567');
      expect(fav.operatorCode, 'telma');

      await client.addFavorite('Alice', '032 12 345 67');
      var list = await client.getFavorites();
      expect(list.map((f) => f.label), ['Alice', 'Zo']);
      expect(list.map((f) => f.operatorCode), ['orange', 'telma']);

      final updated = await client.addFavorite('Zo Misy', '0341234567');
      expect(updated.id, fav.id);
      list = await client.getFavorites();
      expect(list, hasLength(2));
      expect(list.map((f) => f.label), ['Alice', 'Zo Misy']);

      await client.deleteFavorite(fav.id);
      list = await client.getFavorites();
      expect(list.map((f) => f.label), ['Alice']);

      await expectLater(client.addFavorite('Bad', '0412345678'), throwsApiError('INVALID_NUMBER'));
      expect(await client.getFavorites(), hasLength(1));
    });

    test('trie les notifications par date décroissante', () async {
      SharedPreferences.setMockInitialValues({
        'scanmoney_db_v1': jsonEncode({
          'notifications': [
            {
              'id': 'n1',
              'channel': 'push',
              'title': 'Ancienne',
              'body': 'b1',
              'createdAt': '2026-01-01T08:00:00.000Z',
            },
            {
              'id': 'n2',
              'channel': 'sms',
              'title': 'Récente',
              'body': 'b2',
              'createdAt': '2026-01-02T08:00:00.000Z',
            },
          ],
        }),
      });
      final seeded = ApiClient();
      final notifs = await seeded.getNotifications();
      expect(notifs.map((n) => n.title), ['Récente', 'Ancienne']);
      expect(notifs.first.channel, 'sms');
    });
  });
}
