# La Concorde de Desvres — l'appli des musiciens

Appli web privée (installable sur le téléphone) pour les musiciens et bénévoles de La Concorde :

- **Connexion avec un compte Google**, puis **validation par le bureau** : tant qu'une demande n'est pas validée, on ne voit rien.
- **Partitions par pupitre** : chaque musicien ne voit que les parties de son ou ses pupitres, classées par carnet (patriotique, animation, Noël…).
- **Filigrane** : chaque partie ouverte ou téléchargée porte le nom du musicien en travers de la page, et une ligne « Exemplaire de … — usage interne — date » en bas.
- **Agenda** : répétitions, répétitions de pupitre, générales et sorties, avec les morceaux travaillés, le lieu et la tenue. Chaque musicien voit s'il est attendu :
  - l'harmonie est convoquée à chaque répétition ;
  - les instruments d'ordonnance s'y ajoutent quand la case « Instruments d'ordonnance attendus » est cochée (exercice de défilé, par exemple) ;
  - une générale ou une sortie convoque tout le monde ; une répétition de pupitre, les pupitres cochés.
  La prochaine date qui le concerne s'affiche en haut de l'accueil. Code couleur repris de la feuille de route des musiciens : concert en rouge, cérémonie en marine, animation en magenta (couleurs pleines) ; exercice de défilé en bleu pâle, générale en pêche, vie associative en beige, repos en gris, répétition en blanc. Les mentions incertaines (« à confirmer », « horaire inconnu ») apparaissent en rouge italique, ce qu'il faut apporter et la tenue sur fond jaune pâle.
- **Anniversaires** : chaque musicien peut indiquer, s'il le souhaite, le jour et le mois (pas l'année) dans « Mon compte ». Le jour J, l'accueil affiche l'anniversaire à tous ; le bureau voit ceux des deux semaines à venir.
- **Réponses aux dates** : sur chaque date où il est attendu, le musicien répond « Je viens », « Peut-être » ou « Absent ». Le bureau voit le bilan date par date : qui vient, qui hésite, qui est absent, qui n'a pas répondu, avec les pupitres.
- **Pointage des présences** : la personne chargée du pointage ouvre la date, et touche les noms des présents (un clic par personne). L'appli calcule l'assiduité de chacun depuis le 1er septembre (présences / convocations).
- **Matériel et prêts** : inventaire des instruments, tenues et autre matériel (n° de série, taille, état), prêt à un musicien en un clic, retour daté, historique conservé. Chaque musicien voit dans « Mon compte » ce qui lui est prêté.
- **Médailles** : pour chaque musicien, la date de début en société musicale, les années d'interruption et les distinctions déjà reçues. L'appli liste qui a une médaille à demander cette année, qui en aura une l'an prochain, et signale les paliers atteints mais jamais demandés. Barème utilisé : médailles fédérales « musiciens » de la FRSM Hauts-de-France, 5, 10, 15, 20, 30, 40 ans, étoile fédérale à 50 ans, étoile en cravate à 60 ans, grandes médailles à 65, 70 et 75 ans (sources : [page Médailles FRSM](https://frsm-hautsdefrance.fr/21-uncategorised/medailles?start=12), [Étoiles fédérales](https://frsm-hautsdefrance.fr/les-medailles/federales/40-etoiles-federales), [Grandes médailles](https://frsm-hautsdefrance.fr/les-medailles/federales/43-grandes-medailles-federales), [grille tarifaire 2026](https://joomla.fedemusicale59-62.org/images/tarif_medailles_2026.pdf)). À confirmer auprès de la FRSM : le point de départ exact de l'ancienneté et les dates limites de dépôt.
- **Programmes** de concert avec l'ordre des morceaux, **infos pratiques**.
- **Fonctions et droits** : chaque compte peut porter sa fonction (Président, Trésorier adjoint, Bibliothécaire…) et des droits choisis un par un : valider les demandes et gérer les musiciens, gérer l'agenda, déposer les partitions, écrire les programmes, écrire les infos pratiques, pointer les présences, gérer le matériel et les prêts, suivre les médailles. Un **administrateur** a tous les droits ; seul un administrateur peut donner ou retirer des droits.
- **Espace bureau** : chacun n'y voit que les onglets correspondant à ses droits.
- Liens vers Facebook et Instagram.

L'appli est faite de fichiers simples (HTML, CSS, JavaScript), sans étape de compilation. Les comptes, la base de données et les PDF sont chez **Supabase** (offre gratuite, sans carte bancaire). Le site est servi par **Cloudflare Pages**, comme Daily Tone.

### Limites de l'offre gratuite Supabase

- **Mise en pause après une semaine sans activité.** Pour l'éviter, le dépôt contient un automatisme GitHub (`.github/workflows/reveil-supabase.yml`) qui interroge la base deux fois par jour. Si le projet est malgré tout mis en pause, Supabase prévient par e-mail ; il suffit d'ouvrir le tableau de bord Supabase et de cliquer sur **Resume project**. Rien n'est perdu.
- **1 Go pour les fichiers PDF.** Une partie pèse en général quelques centaines de Ko : cela laisse de la marge, mais il vaut mieux déposer des PDF légers plutôt que des scans en très haute définition.
- **Dépôt GitHub public :** GitHub coupe les automatismes programmés d'un dépôt public après 60 jours sans modification. Passer le dépôt en **privé** (Settings > General > Danger Zone > Change visibility) règle la question, et le code n'est alors plus visible de tous. Cloudflare Pages fonctionne aussi avec un dépôt privé.

---

## Mise en route (une seule fois)

### 1. Créer le projet Supabase

1. Créer un compte sur https://supabase.com (avec le compte Google de l'association, par exemple), puis **New project** : nom `la-concorde`, un mot de passe de base de données (à conserver), région **Europe (Paris ou Francfort)**.
2. Une fois le projet prêt : **SQL Editor** > New query > coller tout le contenu de `supabase/schema.sql` > **Run**. Cela crée les tables, les règles de sécurité et le dossier privé des PDF.
3. Toujours dans le SQL Editor, coller et lancer `supabase/agenda-2026-2027.sql` : il remplit l'agenda avec les dates de la feuille de route 2026-2027 (version 20) à partir du 19 décembre 2026. Les dates encore inconnues (concert de printemps, festival de la Délégation…) sont à ajouter dans l'appli dès qu'elles sont fixées.
4. **Project Settings > API** (ou bouton **Connect**) : copier la **Project URL** et la clé publique (**publishable**, ou **anon public** selon l'ancienneté du projet) dans **`js/supabase-config.js`**. Ne jamais y mettre la clé `secret` / `service_role`.

### 2. Brancher la connexion Google

Il faut un « identifiant OAuth » Google, gratuit :

1. Dans Supabase : **Authentication > Sign In / Providers > Google**. Noter l'adresse de rappel affichée (`https://xxxx.supabase.co/auth/v1/callback`).
2. Sur https://console.cloud.google.com (avec le compte de l'association) : créer un projet `la-concorde`, puis aller dans **Google Auth Platform** (ou « API et services > Écran de consentement OAuth ») :
   - **Branding** : nom de l'appli « La Concorde de Desvres », e-mail de contact. Ne pas ajouter de logo (cela déclencherait une vérification par Google).
   - **Audience** : type **Externe**, puis **Publier l'appli** (passer « En production »). Sinon, seuls les comptes ajoutés à la main peuvent se connecter.
   - **Clients** > Créer un client > **Application Web** :
     - Origines JavaScript autorisées : l'adresse de l'appli (étape 3), par ex. `https://la-concorde.pages.dev`
     - URI de redirection autorisés : l'adresse de rappel Supabase notée plus haut.
   - Copier l'**ID client** et le **code secret du client**.
3. Revenir dans Supabase > Google : activer, coller l'ID et le secret, enregistrer.
4. Supabase > **Authentication > URL Configuration** : **Site URL** = l'adresse de l'appli ; ajouter cette même adresse dans **Redirect URLs**.

### 3. Mettre en ligne sur Cloudflare Pages

1. Cloudflare > Workers & Pages > Créer > Pages > **Connecter à Git** > choisir ce dépôt.
2. Préréglage : **Aucun**. Commande de build : *vide*. Répertoire de sortie : `/`.
3. Déployer. Cloudflare donne une adresse du type `https://la-concorde.pages.dev` (on pourra brancher plus tard un nom de domaine propre). C'est cette adresse qu'il faut reporter à l'étape 2.

### 4. Devenir le premier membre du bureau

1. Ouvrir l'appli et se connecter avec Google : la demande part « en attente ».
2. Supabase > SQL Editor, lancer (avec votre adresse) :

   ```sql
   update public.profils set statut = 'valide', role = 'bureau' where email = 'votre.adresse@gmail.com';
   ```

3. Recharger l'appli : la tuile **Espace bureau** apparaît. Ensuite, tout se fait depuis l'appli, y compris donner des droits aux autres membres du bureau.

### 5. Premiers réglages dans l'Espace bureau

1. Onglet **Pupitres et carnets** : créer les pupitres de l'orchestre et les carnets.
2. Onglet **Musiciens** : indiquer pour chacun sa famille (harmonie, instruments d'ordonnance, ou les deux), sa fonction, et ses droits éventuels.
3. Onglet **Agenda** : saisir les prochaines dates.
4. Onglet **Partitions** : déposer les PDF, un fichier par pupitre.
5. Onglets **Programmes** et **Infos pratiques** selon les besoins.
6. Onglet **Demandes** : valider les musiciens au fur et à mesure qu'ils se connectent, en cochant leur pupitre.

### 6. Réglages de l'association

Dans **`js/config.js`** : adresses Facebook et Instagram, et, si l'association garde aussi un Google Agenda, son lien (un bouton « Ouvrir aussi le Google Agenda » apparaît alors sous l'agenda de l'appli). Déposer le logo et la photo dans `img/` (voir `img/LISEZMOI.txt`). Chaque modification poussée sur GitHub est remise en ligne automatiquement par Cloudflare.

---

## Sécurité

- Toutes les règles d'accès sont appliquées **par la base de données** (fichier `supabase/schema.sql`), pas seulement par l'appli : un compte non validé ne lit rien, un musicien ne lit que les parties de ses pupitres, chacun ne peut modifier que ce que ses droits permettent, et personne d'autre qu'un administrateur ne peut changer les droits (ni les siens).
- Après une mise à jour de l'appli qui touche la base, relancer `supabase/schema.sql` dans le SQL Editor : il se relance sans danger et ne supprime aucune donnée.
- Les PDF sont dans un dossier **privé** : aucune adresse publique ne permet de les télécharger.

### Ce que le filigrane protège, et ce qu'il ne protège pas

Le filigrane est ajouté sur l'appareil du musicien au moment où il ouvre la partie. Il dissuade efficacement la diffusion : une partie qui circule ailleurs porte le nom de celui qui l'a téléchargée. En revanche, une personne très technique pourrait récupérer le fichier d'origine avant le filigrane. Pour l'empêcher complètement, il faudrait poser le filigrane côté serveur (une « Edge Function » Supabase), ce qui est possible plus tard sans changer d'hébergeur.

## Installer l'appli sur le téléphone

- **Android (Chrome)** : ouvrir l'adresse, menu ⋮ > « Ajouter à l'écran d'accueil ».
- **iPhone (Safari)** : bouton Partager > « Sur l'écran d'accueil ».
