<p align="center">
  <img src="docs/assets/logo-mindboard.png" alt="Logo MindBoard" width="160">
</p>

<h1 align="center">MindBoard</h1>

<p align="center">
  Extension multi-navigateurs de veille intelligente qui organise tes idées et tes notes grâce à des LLM gratuits (Groq, Mistral, Gemini).
</p>

---

Ce guide explique comment installer l'extension MindBoard dans **Google Chrome** ou **Mozilla Firefox**. Le serveur (API et base de données) est déjà hébergé en ligne : tu n'as rien à installer de ce côté.

## Adresse de l'API

L'extension se connecte à l'API hébergée à l'adresse suivante :

```
https://À-COMPLÉTER.onrender.com
```

<!-- TODO : remplacer l'adresse ci-dessus par l'URL Render définitive une fois le déploiement fait. -->

L'extension construite à partir de ce dépôt est déjà réglée sur cette adresse : il n'y a rien à saisir pour un usage normal. Un compte administrateur peut la vérifier ou la changer dans **Paramètres > Serveur** (voir [Vérifier la connexion au serveur](#vérifier-la-connexion-au-serveur)).

> Le serveur hébergé gratuitement se met en veille quand personne ne l'utilise. La première requête après une pause peut prendre jusqu'à une minute : si la connexion échoue, patiente un peu et réessaie.

## Prérequis

- [Git](https://git-scm.com/) pour récupérer le code.
- [Node.js](https://nodejs.org/) **version 22 ou plus** (`node --version` pour vérifier), qui fournit aussi `npm`.
- Google Chrome (ou un navigateur basé sur Chromium : Edge, Brave…) ou Mozilla Firefox **version 128 ou plus**.

## 1. Récupérer le code

```bash
git clone https://github.com/Annabelle-m/MindBoard.git
cd MindBoard
```

> **Sous Windows avec Chrome**, clone le dépôt dans un dossier dont le chemin ne contient **ni accent ni caractère spécial** (par exemple `C:\dev\MindBoard`). Chrome peut refuser de charger une extension placée dans un dossier comme `C:\Users\Zoé\Téléchargements\…`.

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

1. Clique sur l'icône MindBoard dans la barre d'outils.
2. Crée un compte ou connecte-toi.
3. Sur une page web qui t'intéresse, ouvre de nouveau le popup pour enregistrer le lien sur ton whiteboard.

Les **Paramètres** (lien en bas du popup, ou menu de navigation des pages MindBoard) permettent de gérer tes catégories, le mode clair ou sombre, la langue des textes générés et, si tu le souhaites, ta propre clé d'IA.

## Vérifier la connexion au serveur

Si l'extension n'arrive pas à joindre le serveur (message d'erreur à la connexion, pages vides) :

1. Attends une minute puis réessaie : le serveur était peut-être en veille.
2. Ouvre l'adresse de l'API suivie de `/health` dans un onglet (par exemple `https://À-COMPLÉTER.onrender.com/health`). Si la page ne répond pas, le problème vient du serveur et non de l'extension.
3. **Sous Firefox**, ouvre `about:addons`, clique sur MindBoard, puis sur l'onglet **Permissions** et vérifie que l'accès au site de l'API est autorisé.
4. **Compte administrateur** : dans **Paramètres > Serveur**, l'état du serveur s'affiche (« Connecté » ou « Injoignable »). En cas de problème, l'encart s'ouvre pour corriger l'**URL de l'API** : saisis l'adresse indiquée [plus haut](#adresse-de-lapi), clique sur **Enregistrer**, accepte la demande d'autorisation du navigateur, puis sur **Tester la connexion**.

## Désinstaller

- **Chrome** : dans `chrome://extensions`, clique sur **Supprimer** sur la carte MindBoard.
- **Firefox** : le module temporaire disparaît à la fermeture de Firefox. Pour le retirer avant, clique sur **Supprimer** sous MindBoard dans `about:debugging`.

Tes articles et ton whiteboard sont enregistrés sur le serveur : tu les retrouves en te reconnectant après une réinstallation.
