import 'package:flutter_test/flutter_test.dart';
import 'package:scanmoney_mobile/l10n.dart';

void main() {
  test('les traductions françaises et malagasy ont les mêmes clés', () {
    expect(Translations.fr.keys.toSet(), Translations.mg.keys.toSet());
  });

  test('les traductions retournent le texte demandé', () {
    expect(Translations.tr('fr', 'login'), 'Se connecter');
    expect(Translations.tr('mg', 'login'), 'Hiditra');
    expect(Translations.statusLabel('fr', 'success'), 'Réussi');
    expect(Translations.statusLabel('mg', 'failed'), 'Tsy nahomby');
  });

  test('une langue inconnue retombe sur le français', () {
    expect(Translations.tr('en', 'login'), 'Se connecter');
  });

  test('une clé inconnue est retournée telle quelle', () {
    expect(Translations.tr('fr', 'cle_inconnue'), 'cle_inconnue');
  });
}
