<p align="center">
  <img src="docs/assets/logo-mindboard.png" alt="Logo MindBoard" width="160">
</p>

<h1 align="center">MindBoard</h1>

<p align="center">
  Extension multi-navigateurs de veille intelligente qui organise tes idées et tes notes grâce à des LLM gratuits (Groq, Mistral, Gemini).
</p>

---

Ce guide explique comment installer l'extension MindBoard dans **Google Chrome** ou **Mozilla Firefox**.

## Prérequis

- [Git](https://git-scm.com/) pour récupérer le code.
- [Node.js](https://nodejs.org/) **version 22 ou plus** (`node --version` pour vérifier), qui fournit aussi `npm`.
- Google Chrome (ou un navigateur basé sur Chromium : Edge, Brave…) ou Mozilla Firefox **version 128 ou plus**.

## 1. Récupérer le code

```bash
git clone https://github.com/Annabelle-m/MindBoard.git
cd MindBoard
```

> **Sous Windows avec Chrome**, clone le dépôt dans un dossier dont le chemin ne contient **ni accent ni caractère spécial** (par exemple `C:\dev\MindBoard`). Chrome peut refuser de charger une extension placée dans un dossier comme `C:\Users\Téléchargements\…`.

## 2. Construire l'extension

```bash
cd extension
npm install
npm run build
```

La commande `npm run build` crée le dossier **`extension/dist`**. C'est ce dossier que l'on charge dans le navigateur. Relance `npm run build` après chaque mise à jour du code (`git pull`), puis recharge l'extension dans le navigateur.

## 3a. Installer dans Google Chrome

1. Ouvre `chrome://extensions` dans la barre d'adresse.
2. Active le **Mode développeur** (interrupteur en haut à droite).
3. Clique sur **Charger l'extension non empaquetée**.
4. Sélectionne le dossier **`extension/dist`** du dépôt (le dossier lui-même, pas un fichier à l'intérieur).
5. MindBoard apparaît dans la liste. Clique sur l'icône en forme de pièce de puzzle de la barre d'outils, puis sur l'épingle à côté de **MindBoard** pour garder son icône visible.

L'extension reste installée après un redémarrage de Chrome. Après un nouveau `npm run build`, clique sur le bouton de rechargement (flèche circulaire) de la carte MindBoard dans `chrome://extensions`.

## 3b. Installer dans Mozilla Firefox

Firefox n'accepte une extension non signée que comme **module temporaire** : elle est retirée à chaque fermeture de Firefox et doit être chargée de nouveau.

1. Ouvre `about:debugging#/runtime/this-firefox` dans la barre d'adresse (ou `about:debugging`, puis **Ce Firefox**).
2. Clique sur **Charger un module complémentaire temporaire…**.
3. Dans le dossier **`extension/dist`**, sélectionne le fichier **`manifest.json`**.
4. MindBoard apparaît dans la liste des extensions temporaires. Clique sur l'icône en forme de pièce de puzzle de la barre d'outils, puis sur la roue dentée à côté de **MindBoard** et choisis **Épingler à la barre d'outils**.

Après un nouveau `npm run build`, clique sur **Recharger** sous MindBoard dans `about:debugging`.

## 4. Premiers pas

### Créer ton compte

1. Clique sur l'icône MindBoard dans la barre d'outils pour ouvrir le popup.
2. Clique sur **Créer un compte** (prénom, nom, email et mot de passe de 8 caractères au moins), ou connecte-toi si tu as déjà un compte.
3. À l'inscription, MindBoard t'affiche un **code de récupération**. Note-le : c'est lui qui te permet de changer ton mot de passe si tu l'oublies (**Mot de passe oublié ?** dans le popup).

### Enregistrer un lien

Sur une page qui t'intéresse (article, documentation, vidéo YouTube ou PeerTube, post X ou Instagram…), ouvre le popup :

- **Enregistrer le lien** ajoute la page à ton fil d'attente. Tu peux la ranger tout de suite dans une catégorie, ou en créer une nouvelle.
- **Générer un résumé ou un cours** demande à l'IA de lire la page pour toi (voir plus bas).
- **S'abonner** apparaît quand le site propose un flux (RSS, Atom ou chaîne YouTube) : ses nouveautés arrivent dans **Mes Favoris**.

Tu peux aussi ajouter un lien sans l'ouvrir, avec le bouton **Ajouter un article** en haut des pages MindBoard. Certains sites sont refusés par le serveur (sites interdits) : le popup te l'indique.

### Ranger et retrouver tes liens

Les pages MindBoard s'ouvrent depuis le popup et se parcourent avec le menu de navigation à gauche :

- **Accueil** : ton fil d'attente, les cours que tu as consultés récemment (avec ta progression) et jusqu'à trois **recommandations** par jour, choisies d'après tes centres d'intérêt parmi des sites vérifiés.
- **Bibliothèque** : tous tes articles, filtrés par catégorie ou par état (en attente, avec résumé, avec cours), avec une recherche par titre et un tri par date ou par ordre alphabétique.
- **Whiteboard** : tes liens sous forme de cartes, que tu déplaces librement et que tu filtres par catégorie. Sélectionne plusieurs cartes avec **Maj + clic**, dans l'ordre où tu veux les lire, pour en tirer un seul résumé ou un seul cours, ou pour les enregistrer en **playlist** à suivre l'une après l'autre.
- **Mes Favoris** : le fil des nouveautés des sites et chaînes que tu suis. Tu peux t'abonner à une nouvelle source en collant son adresse.

### Apprendre avec l'IA

À partir d'une carte (ou de plusieurs sur le whiteboard), choisis :

- un **résumé**, concis ou détaillé ;
- un **cours**, adapté à ton niveau (débutant, expérimenté ou expert).

La génération prend en général moins d'une minute et reste enregistrée : tu la relis quand tu veux, avec les liens vers ses sources. Sous un cours, **Créer les exercices** propose des questions à choix, des questions à réponse écrite et des exercices de code. Les réponses écrites et le code sont corrigés par l'IA, qui explique ce qui va et ce qui manque ; le code JavaScript et SQL peut aussi être exécuté directement dans ton navigateur.

L'IA est gratuite et incluse dans MindBoard : plusieurs services gratuits prennent le relais l'un de l'autre si l'un est saturé. Si les quotas gratuits sont épuisés, tu peux ajouter ta propre clé d'IA dans les **Paramètres**.

### Personnaliser

- **Paramètres** (lien en bas du popup, ou dans le menu de navigation) : nom, couleur et icône de tes catégories, centres d'intérêt pour les recommandations, mode clair ou sombre, langue des résumés et des cours (même si la page d'origine est dans une autre langue), clé d'IA personnelle (chiffrée par le serveur et jamais réaffichée) et adresse du serveur.
- **Mon profil** (ton nom, en bas du menu de navigation) : modifier ton nom, ton email ou ton mot de passe, ou supprimer ton compte et toutes ses données.

## Vérifier la connexion au serveur

Si l'extension n'arrive pas à joindre le serveur (message d'erreur à la connexion, pages vides) :

1. Attends une minute puis réessaie : le serveur était peut-être en veille.
2. Ouvre l'adresse de l'API dans un onglet (`https://mindboard-api-a8lr.onrender.com/health`). Si la page ne répond pas, le problème vient du serveur et non de l'extension.
3. **Sous Firefox**, ouvre `about:addons`, clique sur MindBoard, puis sur l'onglet **Permissions** et vérifie que l'accès au site de l'API est autorisé.

> Le serveur hébergé gratuitement se met en veille quand personne ne l'utilise. La première requête après une pause peut prendre jusqu'à une minute : si la connexion échoue, patiente un peu et réessaie.

## Lancer le projet en local (API et base de données)

Les étapes précédentes utilisent le serveur hébergé. Pour faire tourner ta propre API et ta propre base PostgreSQL, il faut en plus [Docker](https://www.docker.com/) avec Docker Compose.

### Configurer

```bash
cp .env.example .env
```

Dans `.env`, remplace chaque `change-me` (mots de passe PostgreSQL, `JWT_SECRET` de 32 caractères au moins, `LLM_KEY_ENCRYPTION_KEY` créée avec `openssl rand -base64 32`). Pour les résumés et les cours, renseigne au moins une clé gratuite parmi `GEMINI_API_KEY`, `OPENROUTER_API_KEY` et `GROQ_API_KEY` ([où les obtenir](docs/config/llm.md)), puis vérifie-les avec `node scripts/test-llm-keys.mjs`. `.env` est ignoré par Git : aucun secret n'est versionné, seul `.env.example` l'est.

### Lancer la base et l'API

```bash
docker compose up -d          # PostgreSQL 17, initialisé par db/init/ au premier lancement
cd api
npm install
npm start                     # API sur http://127.0.0.1:3000
```

Les données sont dans un volume Docker : elles survivent à `docker compose down` puis `docker compose up -d`. Seul `docker compose down -v` les efface. L'API se connecte avec le rôle `veille_api`, aux droits limités ; le rôle propriétaire ne sert qu'aux scripts d'initialisation.

Dans l'extension, ouvre **Paramètres**, mets `http://localhost:3000` dans **URL de l'API**, puis clique sur **Enregistrer** et **Tester la connexion**.

Facultatif : `cd api && npm run create-admins` crée les comptes admin définis dans `.env`, et `node scripts/demo-users.mjs` (API lancée) ajoute des comptes de démonstration.

### Lancer les tests

Chaque commande se lance depuis la racine du dépôt, base Docker démarrée :

```bash
cd api && npm test                 # tests de l'API, sur la base de test mindboard_test, avec un faux LLM
cd extension && npm test           # tests de l'extension
cd extension && npm run check:chrome   # contrôles dans Chromium, avec une fausse API
bash scripts/recette/recette-bdd.sh    # recette SQL : contraintes, droits de veille_api, transaction annulée
```

La base de test est créée par Docker au premier lancement ; aucune clé LLM n'est nécessaire pour les tests.

## Désinstaller

- **Chrome** : dans `chrome://extensions`, clique sur **Supprimer** sur la carte MindBoard.
- **Firefox** : le module temporaire disparaît à la fermeture de Firefox. Pour le retirer avant, clique sur **Supprimer** sous MindBoard dans `about:debugging`.

Tes articles et ton whiteboard sont enregistrés sur le serveur : tu les retrouves en te reconnectant après une réinstallation.