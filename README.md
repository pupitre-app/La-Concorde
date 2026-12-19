# La Concorde de Desvres — l'appli des musiciens

Appli web privée (installable sur le téléphone) pour les musiciens et bénévoles de La Concorde :

- **Connexion avec un compte Google**, puis **validation par le bureau** : tant qu'une demande n'est pas validée, on ne voit rien.
- **Partitions par pupitre** : chaque musicien ne voit que les parties de son ou ses pupitres, classées par carnet (patriotique, animation, Noël…).
- **Filigrane** : chaque partie ouverte ou téléchargée porte le nom du musicien en travers de la page, et une ligne « Exemplaire de … — usage interne — date » en bas.
- **Agenda** : le Google Agenda partagé de La Concorde, intégré.
- **Programmes** de concert avec l'ordre des morceaux, **infos pratiques**.
- **Espace bureau** (réservé aux comptes « membre du bureau ») : valider les demandes, attribuer les pupitres, retirer un accès, déposer les PDF, écrire les programmes et les infos pratiques.
- Liens vers Facebook et Instagram.

L'appli est faite de fichiers simples (HTML, CSS, JavaScript), sans étape de compilation. Les comptes et les PDF sont gérés par **Firebase** (Google). Le site est servi par **Cloudflare Pages**, comme Daily Tone.

---

## Mise en route (une seule fois)

### 1. Créer le projet Firebase

1. Aller sur https://console.firebase.google.com avec le compte Google de l'association, puis **Ajouter un projet** (par ex. `la-concorde`). Google Analytics n'est pas utile.
2. **Passer au forfait Blaze** (paiement à l'usage) : c'est obligatoire depuis 2024 pour stocker des fichiers (Cloud Storage). Une carte bancaire est demandée, mais l'usage reste gratuit dans les quotas gratuits ; pour quelques dizaines de musiciens et quelques centaines de PDF, on reste normalement dedans. Créer une **alerte de budget** (par ex. 1 €) dans la console Google Cloud > Facturation > Budgets et alertes, pour être prévenu au moindre centime. À faire valider par le trésorier.
3. **Authentication** > Commencer > **Google** > Activer > Enregistrer.
4. **Firestore Database** > Créer une base de données > mode production > région `europe-west` (par ex. `eur3` ou `europe-west9` Paris).
5. **Storage** > Commencer > mode production.
6. **Paramètres du projet** (roue dentée) > Vos applications > icône **Web** `</>` > nom `Appli Concorde` > Enregistrer. Copier les valeurs de `firebaseConfig` dans le fichier **`js/firebase-config.js`** de ce dépôt.

### 2. Coller les règles de sécurité

- Firestore Database > **Règles** : remplacer tout par le contenu de `firestore.rules` > Publier.
- Storage > **Règles** : remplacer tout par le contenu de `storage.rules` > Publier.

Ce sont ces règles qui garantissent qu'un musicien non validé ne voit rien et qu'un musicien validé ne voit que son pupitre.

### 3. Mettre en ligne sur Cloudflare Pages

1. Cloudflare > Workers & Pages > Créer > Pages > **Connecter à Git** > choisir `pupitre-app/la-concorde`.
2. Préréglage : **Aucun**. Commande de build : *vide*. Répertoire de sortie : `/`.
3. Déployer. Cloudflare donne une adresse du type `https://la-concorde.pages.dev` (on pourra brancher plus tard un nom de domaine propre).

### 4. Autoriser cette adresse

- Firebase > Authentication > **Paramètres** > Domaines autorisés > Ajouter le domaine : `la-concorde.pages.dev` (sans `https://`).
- Autoriser le téléchargement des PDF depuis l'appli (CORS) : dans `cors.json`, remplacer `https://REMPLACER-PAR-L-ADRESSE-DE-L-APPLI` par l'adresse exacte (par ex. `https://la-concorde.pages.dev`). Puis, dans la console Google Cloud du projet, ouvrir **Cloud Shell** (icône `>_` en haut à droite), y téléverser `cors.json` et lancer :

  ```
  gcloud storage buckets update gs://NOM-DU-BUCKET --cors-file=cors.json
  ```

  `NOM-DU-BUCKET` est la valeur `storageBucket` de `js/firebase-config.js`.

### 5. Devenir le premier membre du bureau

1. Ouvrir l'appli et se connecter avec Google : la demande part « en attente ».
2. Firebase > Firestore Database > collection `users` > votre document : changer `status` en `approved` et `role` en `admin`.
3. Recharger l'appli : la tuile **Espace bureau** apparaît. Ensuite, tout se fait depuis l'appli, y compris nommer d'autres membres du bureau.

### 6. Premiers réglages dans l'Espace bureau

1. Onglet **Pupitres et carnets** : créer les pupitres de l'orchestre et les carnets.
2. Onglet **Partitions** : déposer les PDF, un fichier par pupitre.
3. Onglets **Programmes** et **Infos pratiques** selon les besoins.
4. Onglet **Demandes** : valider les musiciens au fur et à mesure qu'ils se connectent, en cochant leur pupitre.

### 7. Réglages de l'association

Dans **`js/config.js`** : adresses Facebook et Instagram, lien d'intégration du Google Agenda partagé. Déposer le logo et la photo dans `img/` (voir `img/LISEZMOI.txt`). Chaque modification poussée sur GitHub est remise en ligne automatiquement par Cloudflare.

---

## Ce que le filigrane protège, et ce qu'il ne protège pas

Le filigrane est ajouté sur l'appareil du musicien au moment où il ouvre la partie. Il dissuade efficacement la diffusion : une partie qui circule ailleurs porte le nom de celui qui l'a téléchargée. En revanche, une personne très technique pourrait récupérer le fichier d'origine avant le filigrane. Pour l'empêcher complètement, il faudrait ajouter le filigrane côté serveur (Cloud Functions), ce qui est possible plus tard avec le même projet Firebase.

## Installer l'appli sur le téléphone

- **Android (Chrome)** : ouvrir l'adresse, menu ⋮ > « Ajouter à l'écran d'accueil ».
- **iPhone (Safari)** : bouton Partager > « Sur l'écran d'accueil ».
