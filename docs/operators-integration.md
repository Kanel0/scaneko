# Fonctionnement hors ligne et intégration des opérateurs

## 1. Architecture actuelle

Le dépôt ne contient plus de serveur `backend/`. L'application mobile
(`mobile/`) fonctionne entièrement en local :

- `mobile/lib/api_client.dart` simule les opérations à partir d'une base JSON
  stockée dans `SharedPreferences` (clé `scanmoney_db_v1`).
- `flutter_secure_storage` conserve l'identité de l'appareil et le profil.
- `mobile/lib/app_state.dart` gère la session locale, la langue et le
  verrouillage après 2 minutes d'inactivité.
- `mobile/lib/phone_utils.dart` effectue la normalisation des numéros, la
  détection des préfixes et l'analyse des QR/OCR/USSD.
- Aucun appel HTTP n'est effectué : le champ `baseUrl` de `ApiClient` est
  conservé par compatibilité mais n'est pas utilisé.

Le back-office `admin/` (React + Vite) reste un frontend indépendant qui appelle
`/api/auth/*` et `/api/admin/*`. Il nécessite une API d'administration externe
(non incluse dans ce dépôt), configurable via `VITE_API_URL`.

## 2. Opérateurs et préfixes

| Code     | Service       | Préfixes  | Mode local |
|----------|---------------|-----------|------------|
| `orange` | Orange Money  | 32, 37    | `local`    |
| `airtel` | Airtel Money  | 33        | `local`    |
| `telma`  | MVola         | 34, 38    | `local`    |

La détection par préfixe est indicative : l'utilisateur peut corriger
l'opérateur avant de valider.

## 3. Barème des frais

Les frais sont définis dans `_feeTiers` (`mobile/lib/api_client.dart`) :
`[montant min, montant max, frais fixes, pourcentage]`.

| Opérateur | Tranche (Ar)          | Frais fixes | Pourcentage |
|-----------|-----------------------|-------------|-------------|
| Orange    | 0 – 10 000            | 200         | 1,0 %       |
| Orange    | 10 001 – 100 000      | 500         | 0,8 %       |
| Orange    | 100 001 – 500 000     | 1 000       | 0,5 %       |
| Orange    | 500 001 – 2 000 000   | 2 000       | 0,3 %       |
| Airtel    | 0 – 10 000            | 150         | 1,2 %       |
| Airtel    | 10 001 – 100 000      | 400         | 1,0 %       |
| Airtel    | 100 001 – 500 000     | 800         | 0,6 %       |
| Airtel    | 500 001 – 2 000 000   | 1 500       | 0,35 %      |
| Telma     | 0 – 10 000            | 100         | 1,0 %       |
| Telma     | 10 001 – 100 000      | 300         | 0,9 %       |
| Telma     | 100 001 – 500 000     | 700         | 0,55 %      |
| Telma     | 500 001 – 2 000 000   | 1 200       | 0,3 %       |

Le total est arrondi au centième d'Ariary supérieur (multiple de 100 Ar), avec
un minimum de 100 Ar. Un montant hors tranches renvoie `AMOUNT_OUT_OF_RANGE`.

## 4. Plafonds par rôle

| Rôle   | Par opération | Journalier  | Mensuel     |
|--------|---------------|-------------|-------------|
| client | 2 000 000 Ar  | 5 000 000 Ar | 20 000 000 Ar |
| agent  | 5 000 000 Ar  | 20 000 000 Ar | 100 000 000 Ar |
| admin  | 10 000 000 Ar | 50 000 000 Ar | 500 000 000 Ar |

Les dépassements renvoient `LIMIT_EXCEEDED`. Le profil local par défaut est
`client` (`+261340000001`, PIN `123456`).

## 5. Retraits simulés

`ApiClient.createWithdrawal` :

1. Vérifie l'idempotence : une `idempotencyKey` déjà vue renvoie la transaction
   existante avec `replayed: true`.
2. Contrôle le PIN (facultatif si absent), l'opérateur, le numéro puis les
   plafonds.
3. Calcule les frais et génère une référence `SM-AAAAMMJJ-XXXXXX`.
4. Détermine le statut local :
   - deux derniers chiffres = `13` → `failed`, `INSUFFICIENT_BALANCE` ;
   - deux derniers chiffres = `99` → `failed`, `PROVIDER_TIMEOUT` ;
   - sinon → `success`.
5. Enregistre la transaction, ses événements et une notification locale.

Statuts possibles : `pending`, `processing`, `success`, `failed`, `cancelled`,
`ussd_pending`.

## 6. Fonctions exposées par le client local

Les écrans mobiles utilisent l'interface publique de `ApiClient` :

- Authentification/profil : `login`, `me`, `patchMe`, `changePin`,
  `biometricApproval`, `logout`.
- Opérateurs : `getOperators`, `detectOperator`.
- Retraits : `quote`, `createWithdrawal`, `listTransactions`, `getTransaction`,
  `cancelTransaction`, `confirmUssd`.
- Documents : `receiptPdf`, `exportHistory` (`csv` ou `pdf`).
- Favoris et notifications : `getFavorites`, `addFavorite`, `deleteFavorite`,
  `getNotifications`.

## 7. Brancher une API réelle plus tard

L'emplacement à adapter est `mobile/lib/api_client.dart` (ou une nouvelle
implémentation exposant les mêmes méthodes). Points d'attention :

- Ne jamais stocker de secrets (clés API, jetons opérateurs) dans l'application
  mobile ; passer par un serveur intermédiaire pour les API partenaires.
- Utiliser TLS et vérifier les certificats.
- Conserver l'idempotence (`idempotencyKey`) pour éviter les doubles retraits.
- Gérer les webhooks de statut côté serveur avec vérification de signature
  (HMAC-SHA256) et journaliser les événements.
- Maintenir les plafonds, le barème de frais, les alertes de fraude et le
  journal d'audit côté serveur.
- Prévoir des tests de bout en bout en sandbox pour chaque opérateur.

Si une API d'administration est réintroduite, elle devra implémenter les routes
attendues par `admin/src` :

- `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`
- `/api/admin/dashboard`, `/api/admin/transactions`, `/api/admin/users`,
  `/api/admin/operators`, `/api/admin/fees`, `/api/admin/limits`,
  `/api/admin/fraud-alerts`, `/api/admin/reconciliation/*`,
  `/api/admin/audit`

Ne jamais committer de fichiers `.env` contenant des secrets (ils sont ignorés
par `.gitignore`).
