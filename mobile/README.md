# ScanMoney Mobile (Flutter)

Application Flutter de scan de numéros et de cartes de recharge, avec simulation
locale de retraits Mobile Money (Orange Money, Airtel Money, MVola — Madagascar).

L'application fonctionne **hors ligne** : aucune API, aucun backend et aucune
base de données ne sont requis. Les données sont stockées sur le téléphone
(`shared_preferences` et `flutter_secure_storage`).

## Fonctionnalités

- Scan par QR code / code-barres (caméra), OCR hors ligne (ML Kit) sur photo
  caméra ou image importée, saisie manuelle et import depuis les contacts.
- Normalisation des numéros malgaches (`+261`), détection de l'opérateur par
  préfixe et correction manuelle.
- Lecture du montant dans les codes USSD ou après les mots `montant` / `vola`.
- Scan de cartes de recharge : opérateur, code de recharge, copie et code USSD.
- Retrait simulé localement : barème de frais, plafonds par rôle, validation
  PIN, idempotence, notifications locales.
- Historique filtrable (statut, opérateur, date, montant), pagination et exports
  CSV / PDF.
- Détail d'une transaction : timeline, annulation, confirmation USSD et reçu PDF
  partageable.
- Favoris et traduction français / malagasy.
- Verrouillage automatique après 2 minutes d'inactivité.

> Les retraits sont des simulations : un montant se terminant par `13` échoue
> (`Solde insuffisant`), un montant se terminant par `99` échoue
> (`Délai dépassé chez l'opérateur`), les autres réussissent.

## Prérequis

- Flutter 3.x (Dart ^3.14).
- Android 8.0 (API 26) ou plus pour l'OCR, les contacts et l'USSD.

## Lancer

```bash
flutter pub get
flutter run
```

Profil local de démonstration : `+261340000001` / PIN `123456`.
Aucune configuration d'URL d'API n'est nécessaire.

Sur le web, l'OCR, les contacts et la composition USSD ne sont pas disponibles ;
la saisie manuelle et l'historique restent utilisables.

## Permissions Android

Caméra, contacts, biométrie, Internet (le trafic en clair est autorisé pour le
développement).

## Tests

```bash
flutter analyze
flutter test
```
