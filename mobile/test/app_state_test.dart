import 'package:flutter_test/flutter_test.dart';
import 'package:scanmoney_mobile/api_client.dart';
import 'package:scanmoney_mobile/app_state.dart';
import 'package:scanmoney_mobile/models.dart';

void main() {
  group('AppState', () {
    test('détecte l’opérateur hors ligne depuis les préfixes configurés', () {
      final state = AppState(ApiClient());
      state.operators = const [
        OperatorInfo(
          code: 'orange',
          name: 'Orange',
          serviceName: 'Orange Money',
          prefixes: ['32', '37'],
          mode: 'local',
        ),
        OperatorInfo(
          code: 'airtel',
          name: 'Airtel',
          serviceName: 'Airtel Money',
          prefixes: ['33'],
          mode: 'local',
        ),
        OperatorInfo(
          code: 'telma',
          name: 'Telma',
          serviceName: 'MVola',
          prefixes: ['34', '38'],
          mode: 'local',
        ),
      ];

      expect(state.detectOperatorCode('032 12 345 67'), 'orange');
      expect(state.detectOperatorCode('037 12 345 67'), 'orange');
      expect(state.detectOperatorCode('033 12 345 67'), 'airtel');
      expect(state.detectOperatorCode('034 12 345 67'), 'telma');
      expect(state.detectOperatorCode('038 12 345 67'), 'telma');
      expect(state.detectOperatorCode('invalide'), isNull);
      state.dispose();
    });

    test('utilise les préfixes par défaut quand la liste est vide', () {
      final state = AppState(ApiClient());
      expect(state.detectOperatorCode('032 12 345 67'), 'orange');
      expect(state.detectOperatorCode('037 12 345 67'), 'orange');
      expect(state.detectOperatorCode('033 12 345 67'), 'airtel');
      expect(state.detectOperatorCode('034 12 345 67'), 'telma');
      expect(state.detectOperatorCode('038 12 345 67'), 'telma');
      state.dispose();
    });

    test('résout le nom des opérateurs', () {
      final state = AppState(ApiClient());
      state.operators = const [
        OperatorInfo(
          code: 'orange',
          name: 'Orange',
          serviceName: 'Orange Money',
          prefixes: ['32'],
          mode: 'local',
        ),
      ];
      expect(state.operatorName('orange'), 'Orange Money');
      expect(state.operatorName('airtel'), 'Airtel Money');
      expect(state.operatorName('telma'), 'MVola');
      expect(state.operatorName('inconnu'), 'inconnu');
      state.dispose();
    });

    test('traduit les libellés selon la langue', () {
      final state = AppState(ApiClient());
      expect(state.t('login'), 'Se connecter');
      expect(state.statusLabel('success'), 'Réussi');
      state.lang = 'mg';
      expect(state.t('login'), 'Hiditra');
      expect(state.statusLabel('success'), 'Nahomby');
      state.dispose();
    });
  });
}
