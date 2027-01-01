# Intégration des opérateurs Mobile Money

Le serveur centralise les appels vers Orange Money, Airtel Money et MVola.
Chaque opérateur a un mode configuré en base (`operators.mode`) :

| Mode  | Effet |
|-------|-------|
| `mock` | Simulateur de développement (comportement prédéfini). |
| `ussd` | Solution de repli : génère le code USSD à composer, sans transaction exécutée. |
| `api`  | Appel de l'API partenaire réelle (à implémenter). |

Le mode se règle dans le back-office (page « Plafonds & frais ») ou avec la variable `OPERATOR_MODE`.

## 1. Accès aux API
L'accès aux API de retrait est réservé aux partenaires agréés. Il faut obtenir auprès de chaque opérateur :
- un contrat marchand ou partenaire ;
- des identifiants (clé d'API, secret, identifiant marchand) et l'URL sandbox puis production.

## 2. Brancher une API réelle
L'emplacement d'intégration est `backend/src/services/operators/api.js`.
Le serveur appelle :

```js
adapter.initiate({ operator, reference, phone, amount })
```

La fonction doit retourner :
- `{ ok: true, providerRef, status: 'processing' }` si la demande est acceptée ;
- `{ ok: false, failureCode, failureMessage }` si elle est refusée.

Les variables d'environnement à ajouter (exemple) dans `backend/.env` :

```
ORANGE_API_URL=
ORANGE_CLIENT_ID=
ORANGE_CLIENT_SECRET=
AIRTEL_API_URL=
AIRTEL_CLIENT_ID=
AIRTEL_CLIENT_SECRET=
MVOLA_API_URL=
MVOLA_CONSUMER_KEY=
MVOLA_CONSUMER_SECRET=
```

Ne jamais committer ces secrets.

## 3. Mise à jour du statut (webhook)
Les opérateurs notifient la fin de l'opération sur :

```
POST /api/webhooks/operators/:code
```

Corps : `{ "providerRef": "...", "status": "success|failed|cancelled|processing", "failureCode": "...", "failureMessage": "..." }`

Si `OPERATOR_WEBHOOK_SECRET` est défini, l'en-tête `X-Signature` doit contenir le HMAC-SHA256 hexadécimal du corps brut.

## 4. Repli USSD
Si l'accès API n'est pas accordé, mettre l'opérateur en mode `ussd`.
Le modèle USSD se paramètre dans le back-office (`#111*1*{local_phone}*{amount}#`).
L'application mobile affiche le code, permet de le composer et de confirmer le résultat.

## 5. Notifications SMS et push
Les envois sont simulés dans `backend/src/services/notifications.js` (stockage en base + journal).
Pour la production :
- brancher Firebase Cloud Messaging pour le push ;
- brancher une passerelle SMS pour les messages texte et l'OTP.

## 6. Vérifications
- Test de bout en bout en sandbox pour les trois opérateurs.
- Test de coupure réseau : aucune transaction en double (clé d'idempotence `Idempotency-Key`).
- Vérifier TLS, plafonds, alertes de fraude et journal d'audit.
