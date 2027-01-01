# Guide utilisateur — ScanMoney (Français / Malagasy)

## Français

### 1. Premier lancement

1. Ouvrez l'application. Aucun compte en ligne n'est nécessaire : un profil local
   de démonstration est chargé automatiquement (`Client Démo`, téléphone
   `+261340000001`, PIN `123456`).
2. Toutes les données restent sur votre téléphone (profil, transactions, favoris,
   notifications). L'application ne se connecte à aucun serveur.
3. Après 2 minutes sans interaction, la session locale se ferme. Touchez
   « Réessayer » pour recharger vos données locales.

> Les retraits sont simulés localement : aucun argent réel n'est envoyé à un
> opérateur. Voir la section « Demander un retrait » pour les règles de simulation.

### 2. Écran Scanner (accueil)

L'application s'ouvre sur l'onglet **Scanner**. Trois onglets sont disponibles en
bas : **Scanner**, **Historique** et **Favoris**.

- **QR code** : placez un QR code dans le cadre de visée. Le numéro, l'opérateur
  et éventuellement le montant sont détectés automatiquement.
- **Lire un numéro (OCR)** : prenez en photo un numéro écrit ou affiché. La
  reconnaissance se fait sur le téléphone (Android, ML Kit), même sans réseau.
- **Importer une image** : choisissez une photo de la galerie pour lire le numéro
  par OCR.
- **Saisie manuelle** : tapez le numéro malgache (ex. `034 12 345 67`).
- **Depuis les contacts** : choisissez un contact ; seuls les numéros malgaches
  valides apparaissent.
- **Scanner une carte de recharge** : lit un code de recharge écrit (OCR) ou un
  QR/USSD de recharge.
- La torche peut être activée depuis l'icône en haut à droite.

Sur navigateur web, l'OCR, les contacts et la composition USSD ne sont pas
disponibles ; utilisez la saisie manuelle.

### 3. Vérifier le numéro et l'opérateur

1. Le numéro est normalisé au format `+261XXXXXXXXX` et affiché en format local
   (`034 12 345 67`).
2. L'opérateur est détecté par préfixe :
   - `32`, `37` → Orange Money
   - `33` → Airtel Money
   - `34`, `38` → MVola (Telma / Yas)
3. Vous pouvez corriger le numéro ou sélectionner un autre opérateur.
4. Si un montant a été lu dans le QR/OCR/USSD, il est affiché.
5. Touchez l'étoile en haut pour enregistrer le numéro dans vos favoris, puis
   « Continuer » pour ouvrir la demande de retrait.

### 4. Demander un retrait (simulation locale)

1. Saisissez le montant en Ariary.
2. Touchez « Calculer les frais » pour voir les frais, le total et vos plafonds.
3. Touchez « Valider le retrait ».
4. Confirmez avec votre PIN (par défaut `123456`). Si la biométrie est activée
   sur le profil local et disponible sur l'appareil, cette option peut être
   proposée.
5. Le résultat est calculé localement :
   - montant se terminant par `13` → statut **Échoué** (`Solde insuffisant`) ;
   - montant se terminant par `99` → statut **Échoué** (`Délai dépassé chez
     l'opérateur`) ;
   - tout autre montant → statut **Réussi**.
6. Une notification locale est créée pour chaque retrait.
7. Une clé d'idempotence empêche qu'un même envoi soit enregistré deux fois.

Plafonds appliqués au rôle `client` : 2 000 000 Ar par opération,
5 000 000 Ar par jour, 20 000 000 Ar par mois.

Les frais sont calculés par tranches selon l'opérateur (par exemple pour Orange :
200 Ar + 1 % jusqu'à 10 000 Ar, 500 Ar + 0,8 % jusqu'à 100 000 Ar, etc.) et
arrondis au centième supérieur d'Ariary (minimum 100 Ar).

### 5. Détail d'une transaction

- Affiche statut, montant, frais, total, référence, bénéficiaire et date.
- La timeline liste les étapes de l'opération.
- Une transaction active (en attente, en cours ou USSD à composer) peut être
  annulée.
- Si une transaction attend une confirmation USSD, le code peut être copié,
  composé, puis confirmé ou marqué comme non confirmé.
- Le bouton « Partager le reçu (PDF) » génère et partage un reçu PDF.

### 6. Historique

- Filtrez par statut, opérateur, date de début/fin et montant minimum/maximum.
- Les résultats sont paginés (« Charger plus »).
- Exportez la liste filtrée en CSV ou en PDF avec les boutons en bas de l'écran.
- Touchez une opération pour ouvrir son détail.

### 7. Favoris

- Ajoutez un favori depuis l'onglet Favoris (libellé + numéro) ou depuis l'écran
  de vérification du numéro avec l'étoile.
- Un numéro déjà enregistré est mis à jour au lieu d'être dupliqué.
- Utilisez un favori pour ouvrir directement la vérification du numéro, ou
  supprimez-le avec l'icône corbeille.

### 8. Cartes de recharge

1. Depuis l'écran Scanner, touchez « Scanner une carte de recharge » (ou scannez
   un QR de recharge).
2. L'application détecte l'opérateur (Orange, Airtel, Yas) et extrait le code de
   recharge.
3. Vérifiez ou corrigez l'opérateur et le code.
4. Touchez « Copier le code » pour copier le code, ou « Composer le code USSD »
   pour composer le code sur le clavier téléphonique s'il est fourni. En cas
   d'échec, le code USSD est copié dans le presse-papiers.

### 9. Notifications et données locales

- Les notifications locales (retrait réussi ou échoué) sont enregistrées sur le
  téléphone ; l'écran Notifications permet d'ouvrir la transaction concernée
  lorsqu'il est accessible.
- Aucune donnée n'est envoyée sur Internet : le profil, les transactions, les
  favoris et les notifications restent dans le stockage local de l'application.
- Les traductions françaises et malagasy sont intégrées à l'application.

---

## Malagasy

### 1. Fanokafana voalohany

1. Sokafy ny fampiharana. Tsy mila kaonty an-tserasera : misy mombamomba
   fitsapana lehibe ao an-toerana (`Client Démo`, laharana `+261340000001`,
   PIN `123456`).
2. Mijanona ao amin'ny finday ny angona rehetra (mombamomba, fifampiraharahana,
   tianao, fampahafantarana). Tsy misy fifandraisana amin'ny mpizara.
3. Rehefa 2 minitra tsy misy fiasana dia mihidy ho azy ny kaonty ao an-toerana.
   Tsindrio « Andramo indray » hamerenana ny angona ao an-toerana.

> Fitsapana ihany ny fanalana vola : tsy misy vola tena alefa amin'ny mpitantana.

### 2. Fizarana Fandinihana (fandraisana)

Ny fampiharana dia misokatra amin'ny fizarana **Fandinihana**. Misy fizarana
telu any ambany : **Fandinihana**, **Tantara** ary **Tianao**.

- **QR code** : apetraho ao anatin'ny kisary ny QR code. Hita ho azy ny laharana,
  ny mpitantana ary indraindray ny vola.
- **Vakio laharana (OCR)** : rahafo laharana voasoratra na aseho. Eto an-telika
  ny famakiana (Android, ML Kit), na tsy misy tambajotra aza.
- **Hampiditra sary** : safidio sary avy amin'ny galeria hamakiana laharana.
- **Hanoratra manokana** : soraty ny laharana malagasy (ohatra `034 12 345 67`).
- **Avy amin'ny fifandraisana** : safidio fifandraisana iray ; ny laharana
  malagasy mety ihany no aseho.
- **Diniho karatra fameno crédit** : mamaky kaody fameno crédit voasoratra
  (OCR) na QR/USSD.
- Azo alefa ny jiro amin'ny kisary any ambony ankavanana.

Amin'ny navigateur tsy misy OCR, fifandraisana ary USSD ; ampiasao ny fanoratana
manokana.

### 3. Hamafiso ny laharana sy ny mpitantana

1. Avoaka amin'ny endrika `+261XXXXXXXXX` ny laharana ary aseho amin'ny endrika
   eto an-toerana (`034 12 345 67`).
2. Fantatra amin'ny loha-isa ny mpitantana :
   - `32`, `37` → Orange Money
   - `33` → Airtel Money
   - `34`, `38` → MVola (Telma / Yas)
3. Azonao ahitsy ny laharana na safidiana mpitantana hafa.
4. Raha misy vola voavaky tamin'ny QR/OCR/USSD dia aseho izy.
5. Tsindrio ny kintana any ambony hahitana ny laharana ao amin'ny tianao, dia
   « Hanohy » hankanesana amin'ny fangatahana fanalana vola.

### 4. Fangatahana fanalana vola (fitsapana ao an-toerana)

1. Ampidiro ny vola amin'ny Ariary.
2. Tsindrio « Kajio ny sarany » hahitana ny sara, ny totaly ary ny fetra.
3. Tsindrio « Hamarina ny fanalana ».
4. Hamafiso amin'ny PIN (`123456` tsy voahova). Raha voasokatra ny biometrika
   amin'ny mombamomba ao an-toerana dia mety haseho izany safidy izany.
5. Kajiana ao an-toerana ny valiny :
   - vola mifarana amin'ny `13` → sata **Tsy nahomby** (`Tsy ampy vola`) ;
   - vola mifarana amin'ny `99` → sata **Tsy nahomby** (`Nihoatra ny fotoana
     tamin'ny mpitantana`) ;
   - vola hafa → sata **Nahomby**.
6. Misy fampahafantarana ao an-toerana ho an'ny fanalana tsirairay.
7. Ny fanalahidy idempotence dia miaro tsy hanoratra indroa ny fangatahana iray.

Fetra ho an'ny `client` : 2 000 000 Ar isaky ny fifampiraharahana,
5 000 000 Ar isan'andro, 20 000 000 Ar isam-bolana.

Kajiana amin'ny ambaratonga isaky ny mpitantana ny sara ary avoaka amin'ny
Ariary (farafahakeliny 100 Ar).

### 5. Antsipirian'ny fifampiraharahana

- Aseho ny sata, vola, sara, totaly, teny fanondroana, mpandray ary daty.
- Ny fandehanana dia mampiseho ny dingana rehetra.
- Azo foana ny fifampiraharahana mbola mandeha (miandry, eo am-panaovana na USSD
  atao).
- Raha miandry fanamarinana USSD ny fifampiraharahana dia azo adika sy atao ny
  kaody, dia hamafisina na marihina fa tsy voamarina.
- Ny bokotra « Zarao ny rositra (PDF) » mamorona sy mizara rositra PDF.

### 6. Tantara

- Sivano araka ny sata, mpitantana, daty fanombohana/fifaranana ary vola kely
  indrindra/lehibe indrindra.
- Misaraka pejy ny valiny (« Hampiditra bebe kokoa »).
- Avadiho CSV na PDF ny lisitra sivana amin'ny bokotra any ambany.
- Tsindrio fifampiraharahana iray hahitana ny antsipiriany.

### 7. Tianao

- Manampy tianao amin'ny fizarana Tianao (anarana + laharana) na amin'ny kintana
  eo amin'ny efijery fanamarinana laharana.
- Raha efa misy ny laharana dia havaozina fa tsy averina roa.
- Ampiasao ny tianao hankanesana mivantana amin'ny fanamarinana laharana, na
  delao amin'ny kisary fako.

### 8. Karatra fameno crédit

1. Avy amin'ny efijery Fandinihana, tsindrio « Diniho karatra fameno crédit »
   (na diniho QR fameno crédit).
2. Fantatry ny fampiharana ny mpitantana (Orange, Airtel, Yas) ary mamoaka ny
   kaody fameno crédit.
3. Hamafiso na ahitsio ny mpitantana sy ny kaody.
4. Tsindrio « Adikao ny kaody » handikana ny kaody, na « Ataovy ny kaody USSD »
   hanehoana ny kaody USSD raha misy. Raha tsy mety dia adika ao amin'ny
   presse-papiers ny kaody USSD.

### 9. Fampahafantarana sy angona ao an-toerana

- Voatahiry ao amin'ny finday ny fampahafantarana (fanalana nahomby na tsy
  nahomby) ; ny efijery Fampahafantarana ahafahana manokatra ny fifampiraharahana
  mifandraika amin'izany raha azo idirana izy.
- Tsy misy angona alefa amin'ny Internet : ny mombamomba, fifampiraharahana,
  tianao ary fampahafantarana dia mijanona ao amin'ny fitahirizana ao an-toerana.
- Misy ny fandikan-teny frantsay sy malagasy ao anatin'ny fampiharana.
