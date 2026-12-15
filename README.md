<p align="center">
  <img src="docs/assets/logo-mindboard.png" alt="Logo MindBoard" width="160">
</p>

<h1 align="center">MindBoard</h1>

<p align="center">
  Extension multi-navigateurs de veille intelligente qui organise tes idées et tes notes grâce à des LLM gratuits (Groq, Mistral, Gemini).
</p>

---

> Le guide complet (lancement avec Docker Compose, configuration, installation de l'extension sous Chrome et Firefox, tests) sera rédigé dans la tâche E-04. En attendant, voir [AGENTS.md](AGENTS.md) et [docs/CURRENTS.md](docs/CURRENTS.md).

## Comptes admin

L'espace admin ([spec](docs/specs/admin.md)) n'est visible que des comptes administrateurs. Pour créer les deux comptes admin :

1. Dans `.env`, remplir `ADMIN_1_EMAIL`, `ADMIN_1_PASSWORD`, `ADMIN_2_EMAIL` et `ADMIN_2_PASSWORD` (8 caractères au moins, `change-me` est refusé).
2. Base lancée (`docker compose up -d`), exécuter `cd api && npm run create-admins`.

Le script se connecte avec le rôle propriétaire, car `veille_api` ne peut pas écrire `users.is_admin`. Relancé, il remet le mot de passe de `.env` sans créer de doublon. Après une connexion avec l'un de ces comptes, le lien « Administration » apparaît dans la navigation de l'extension.

Pour avoir des comptes à administrer, l'API lancée (`cd api && npm start`), exécuter depuis la racine `node scripts/demo-users.mjs` : 8 utilisateurs fictifs (`…@demo.mindboard.fr`, mot de passe `demo-mindboard`) avec catégories et articles. Le script est relançable sans créer de doublon.

## Identité visuelle

| Fichier | Usage |
| --- | --- |
| [docs/assets/logo-mindboard.png](docs/assets/logo-mindboard.png) | Logo sur fond transparent (README, documents), source des icônes de l'extension |
| [docs/assets/icon-mindboard.png](docs/assets/icon-mindboard.png) | Variante sur fond orange, 512 px |
| `extension/static/icons/icon-{16,32,48,128}.png` | Icônes déclarées dans le manifest, favicon et logo affiché dans le popup et les pages de l'extension |
