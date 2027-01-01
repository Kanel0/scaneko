# Scaneko

Application mobile Flutter de scan de numéros et de cartes de recharge, avec simulation
locale de retraits Mobile Money à Madagascar (Orange Money, Airtel Money, MVola), et site
web public pour télécharger l'application Android.

L'application mobile fonctionne **100 % hors ligne** : aucune API ni base de données
serveur n'est nécessaire. Toutes les données (profil, transactions, favoris,
notifications) sont stockées sur le téléphone.

> Le dossier `backend/` a été retiré du dépôt et le back-office `admin/` a été remplacé
> par le site `site/` dédié au téléchargement de l'application mobile Scaneko.

## Structure du dépôt

```
.
├── mobile/                  Application Flutter (Android en priorité, web partiel)
├── site/                    Site public Scaneko (React + Vite) de téléchargement de l'APK
├── docs/
│   ├── guide-utilisateur.md Guide utilisateur FR / Malagasy
│   └── operators-integration.md Fonctionnement hors ligne et intégration opérateurs
├── .github/workflows/       CI, CD (releases) et déploiement du site sur GitHub Pages
├── docker-compose.yml       Base PostgreSQL historique, non requise par l'app mobile
└── logo.jpeg
```

## Fonctionnalités de l'application mobile

- **Scan de numéros** : QR code / code-barres à la caméra, OCR sur photo ou image
  importée (ML Kit, Android), saisie manuelle, sélection depuis les contacts.
- **Normalisation malgache** : conversion vers `+261XXXXXXXXX`, préfixes 32/37
  (Orange), 33 (Airtel), 34/38 (Telma / MVola / Yas), correction manuelle de
  l'opérateur.
- **Montant détecté** : lecture du montant dans un code USSD ou après les mots
  `montant` / `vola`.
- **Cartes de recharge** : scan OCR ou QR, détection de l'opérateur et du code,
  copie du code, composition du code USSD si présent.
- **Favoris** : ajout, modification, suppression et réutilisation rapide d'un numéro.
- **Retrait Mobile Money simulé localement** : calcul des frais par tranche,
  contrôle des plafonds par rôle, validation par PIN, clé d'idempotence,
  notifications locales et reçu PDF partageable.
- **Historique** : filtres (statut, opérateur, date, montant), pagination,
  export CSV et PDF.
- **Détail d'une transaction** : suivi chronologique, annulation si active,
  confirmation USSD, partage du reçu PDF.
- **Stockage local** : `shared_preferences` pour la base locale JSON,
  `flutter_secure_storage` pour l'identité de l'appareil et le profil.
- **Verrouillage automatique** : fermeture de la session locale après 2 minutes
  d'inactivité.
- **Langues** : chaînes françaises et malagasy.

### Simulation des retraits

Aucun argent réel n'est transféré. Le résultat dépend des deux derniers chiffres
du montant :

| Montant | Statut simulé | Code d'échec |
|---------|---------------|--------------|
| se termine par `13` | `failed` | `INSUFFICIENT_BALANCE` |
| se termine par `99` | `failed` | `PROVIDER_TIMEOUT` |
| autre | `success` | — |

Profil local de démonstration : `Client Démo`, téléphone `+261340000001`,
PIN `123456`, rôle `client` (plafonds 2 000 000 Ar par opération,
5 000 000 Ar par jour, 20 000 000 Ar par mois).

## Lancer l'application mobile

Prérequis : Flutter 3.x (Dart ^3.14), Android SDK pour un build Android.

```bash
cd mobile
flutter pub get
flutter run
```

Aucun backend, aucune migration de base de données et aucune variable
d'environnement ne sont nécessaires. Sur le web, l'OCR, les contacts et la
composition USSD ne sont pas disponibles ; la saisie manuelle reste utilisable.

## Site web Scaneko (téléchargement de l'app mobile)

```bash
cd site
npm ci
npm run dev
```

Le site présente les fonctionnalités de Scaneko et permet de télécharger
l'application Android (fichier `scaneko.apk`). Il ne dépend d'aucune API.
Le bouton de téléchargement cible par défaut `./scaneko.apk` (l'APK est copié
à côté du site lors du déploiement), avec un lien de secours vers les releases
GitHub. L'URL peut être surchargée avec la variable de build `VITE_APK_URL`.

Le déploiement sur GitHub Pages est automatique sur `push` vers `main` via
`.github/workflows/pages.yml` (activer GitHub Pages avec la source
« GitHub Actions » dans les paramètres du dépôt). L'APK release y est construit
et publié avec le site.

### Déploiement sur Vercel

Le projet Vercel doit utiliser le dossier `site/` comme racine :

- **Root Directory** : `site` (remplacer l'ancien `admin` dans
  Project Settings → Build & Deployment → Root Directory)
- **Framework Preset** : Vite
- **Install Command** : `npm ci`
- **Build Command** : `npm run build`
- **Output Directory** : `dist`

Ces réglages sont aussi décrits dans `site/vercel.json`. Un APK Android arm64
est publié dans `site/public/scaneko.apk` (et reconstruit/copié par les workflows
lors des déploiements).

Pour le nom de domaine :

- Dans Project Settings → General → **Project Name**, mettre `scaneko` pour
  obtenir `https://scaneko.vercel.app` (si disponible).
- Dans Project Settings → **Domains**, ajouter le domaine personnalisé souhaité
  et configurer les enregistrements DNS chez le registrar.

## Tests

```bash
# Mobile : analyse statique + tests unitaires (PhoneUtils, ApiClient, modèles, l10n, AppState)
cd mobile
flutter analyze
flutter test

# Site Scaneko : tests unitaires Vitest (configuration et liens de téléchargement)
cd site
npm test
```

Les tests mobiles couvrent notamment la normalisation des numéros, le parsing
QR/OCR/USSD, le parsing des cartes de recharge, la base locale, les frais,
plafonds, retraits simulés, l'idempotence, l'historique, les exports CSV/PDF,
les favoris et les notifications.

## CI/CD (GitHub Actions)

- `.github/workflows/ci.yml` : déclenché sur `push` vers `main` et sur les
  pull requests. Lance `flutter analyze`, `flutter test --coverage` (mobile)
  puis `npm test` et `npm run build` (site), et publie les artefacts de
  couverture et le build du site.
- `.github/workflows/cd.yml` : déclenché sur un tag `v*` ou manuellement.
  Construit l'APK Android release et le site Scaneko, puis publie une release
  GitHub avec l'APK et `scaneko-site-dist.tar.gz` (ou des artefacts en
  déclenchement manuel).
- `.github/workflows/pages.yml` : construit l'APK et le site sur `push` vers
  `main`, copie l'APK en `scaneko.apk` dans le site et déploie le tout sur
  GitHub Pages.

## Documentation

- [Guide utilisateur (FR / Malagasy)](docs/guide-utilisateur.md)
- [Fonctionnement hors ligne et intégration des opérateurs](docs/operators-integration.md)
- [README mobile](mobile/README.md)
