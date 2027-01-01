# ScanMoney Mobile (Flutter)

Application Android de scan de numéros et de retrait Mobile Money
(Orange Money, Airtel Money, MVola — Madagascar).

## Fonctionnalités
- Inscription par téléphone + code SMS (OTP), PIN 4 ou 6 chiffres, biométrie.
- Verrouillage automatique après 2 minutes d'inactivité.
- Scan par QR code (caméra), OCR hors ligne (ML Kit) sur photo caméra ou image importée.
- Saisie manuelle et import depuis les contacts.
- Normalisation du numéro (+261), détection de l'opérateur et correction manuelle.
- Retrait : montant, frais et total, validation PIN ou biométrie, clé d'idempotence.
- Suivi du statut, code USSD (repli), annulation, reçu PDF partageable.
- Historique filtrable (date, opérateur, montant, statut) et export CSV/PDF.
- Favoris, notifications, profil, changement de PIN, langue français / malagasy.

## Prérequis
- Flutter 3.x, Android 8.0 (API 26) ou plus.
- Backend ScanMoney démarré (voir la racine du projet).

## Lancer
```
cd backend && npm install && npm run db:migrate && npm run db:seed && npm run dev
cd mobile && flutter pub get && flutter run
```

Par défaut l'API est appelée sur `http://10.0.2.2:4000` (émulateur Android).
Pour un téléphone réel, indiquer l'adresse IP de la machine :
```
flutter run --dart-define=API_BASE_URL=http://192.168.1.10:4000
```

Compte de démonstration (après `db:seed`) : `+261340000001` / PIN `123456`.

## Permissions Android
Caméra, contacts, biométrie, Internet. Le trafic HTTP en clair est autorisé pour le développement.

## Tests
```
flutter analyze
flutter test
```
