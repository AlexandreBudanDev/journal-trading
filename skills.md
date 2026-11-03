# skills.md — Contexte projet

> Fichier de référence pour toute personne ou agent IA qui travaille sur ce dépôt.
> **À lire avant toute modification**, et à mettre à jour dès qu'une convention, une commande ou la structure change.
> Architecture détaillée et décisions : [`architecture.md`](./architecture.md).

## 1. Le projet

Journal de trading personnel, auto-hébergé. Le trader (courtier XTB, sans API) saisit :

- le **plan** de la journée (contexte, niveaux, scénarios, limites de risque) ;
- ses **trades** (chiffres + raison, setup, émotion, plan respecté) ;
- son **bilan** de fin de séance.

L'app calcule les métriques (R, espérance, statistiques par setup). Un **serveur MCP** exposera
ensuite les données à Claude pour produire un bilan de séance à la demande.

Mono-utilisateur, mais exposé sur Internet : la sécurité est traitée comme pour une app multi-utilisateur
(chaque table porte un `user_id`, toute requête filtre dessus).

## 2. Stack

| Couche      | Choix                                                                |
| ----------- | -------------------------------------------------------------------- |
| Langage     | TypeScript strict partout (Node 22+)                                 |
| Monorepo    | pnpm workspaces                                                      |
| Front       | Nuxt 4 (Vue 3), mode SPA, build statique                             |
| API         | Fastify 5 + `fastify-type-provider-zod` (validation Zod 4)           |
| Base        | PostgreSQL 16 + Drizzle ORM (migrations SQL `drizzle-kit`)           |
| Auth        | Sessions en base, cookie httpOnly, Argon2id                          |
| Tests       | Vitest (unitaires + intégration API sur vraie base)                  |
| Conteneurs  | Docker Compose ; Caddy sert le front et route `/api`                 |

Avant d'ajouter une dépendance : vérifier qu'aucune brique existante ne couvre le besoin et le justifier dans `architecture.md`.

## 3. Arborescence

```
journal-trading/
├── apps/
│   ├── api/                      # API Fastify
│   │   ├── drizzle/              # Migrations SQL générées (versionnées, ne jamais éditer à la main)
│   │   ├── src/
│   │   │   ├── app.ts            # Assemblage de l'app (sans écoute réseau, testable)
│   │   │   ├── server.ts         # Point d'entrée : écoute, arrêt propre, tâches périodiques
│   │   │   ├── config/env.ts     # Variables d'environnement validées par Zod
│   │   │   ├── db/               # Client, schéma Drizzle, runner de migrations
│   │   │   ├── modules/<domaine>/  # Un dossier par domaine métier (voir §4) :
│   │   │   │                       #   auth, health, referentials (actifs, setups, émotions),
│   │   │   │                       #   journal (journées et trades), fx (taux BCE), market (bougies), profile (compte),
│   │   │   │                       #   mcp (serveur MCP, jetons, retours de Claude)
│   │   │   ├── shared/           # Erreurs typées, gestionnaire d'erreurs, garde d'origine
│   │   │   └── cli/              # Scripts d'administration (création de compte, données de test)
│   │   └── test/                 # Tests d'intégration (app.inject + Postgres réel)
│   └── web/                      # Front Nuxt 4
│       ├── app/
│       │   ├── pages/            # Routes (privées par défaut)
│       │   ├── layouts/          # default (app connectée), blank (connexion)
│       │   ├── middleware/       # auth.global.ts : garde de routes
│       │   ├── composables/      # État partagé (useAuth…)
│       │   ├── components/
│       │   ├── utils/            # Client API, helpers (auto-importés)
│       │   └── assets/css/       # main.css : jetons de design ; accessibility.css : réglages du compte
│       ├── Caddyfile             # Caddy du conteneur web : statique, CSP, routage /api
│       └── scripts/csp.mjs       # Génère la CSP (empreintes des scripts inline) au build
├── packages/
│   └── shared/                   # Code partagé front/API : enums, schémas Zod, calculs métier
├── deploy/                       # Branchement sur la plateforme (dépôt plateforme)
│   ├── compose.prod.yml          # Stack de production : web (réseau edge), api, db
│   ├── register.sh               # Enregistre le site Caddy et les hooks de sauvegarde
│   ├── backup.dump               # Hook de sauvegarde : pg_dump sur stdout
│   ├── restore-db.sh             # Restauration de la base depuis un dump sur stdin
│   ├── lib.sh                    # Chemins et commande compose communs
│   └── .env.example              # Variables de production
├── .github/workflows/ci.yml      # CI : format, lint, typage, tests, build, shellcheck
├── docs/deploiement.md           # Déploiement de l'app sur serveur, exploitation, restauration
├── compose.yml                   # Environnement local (db seule, ou stack complète via profil `app`)
├── skills.md                     # Ce fichier
└── architecture.md               # Décisions d'architecture et modèle de données
```

## 4. Conventions

### Code

- **Un module API = 4 fichiers** dans `modules/<domaine>/` :
  - `*.repository.ts` : requêtes Drizzle uniquement, aucune règle métier ;
  - `*.service.ts` : règles métier, ignore HTTP, lève des `AppError` ;
  - `*.routes.ts` : déclaration des routes, schémas Zod d'entrée et de sortie ;
  - `*.plugin.ts` (optionnel) : décorations et hooks Fastify.
- **Injection par constructeur** (`new Service(new Repository(db))`) : pas de singleton global, tests simples.
- **Erreurs** : lever une sous-classe d'`AppError` (`shared/errors.ts`). Le gestionnaire global produit
  toujours le format `{ error: { code, message, details? } }` (`ApiError` dans `@tj/shared`).
- **Validation** : toute entrée HTTP passe par un schéma Zod déclaré sur la route. Les schémas réutilisés
  par le front vivent dans `packages/shared/src/schemas/`.
- **Calculs métier** (risque, R, espérance) : uniquement dans `packages/shared/src/trading/metrics.ts`,
  fonctions pures testées. Les sessions de trading vivent dans `sessions.ts`, les statistiques dans `statistics.ts`, à côté. **Jamais stockés en base** (valeurs dérivées).
- **Devises** : la valeur du point est dans la devise de l'actif, les montants restitués et les frais en
  euros. Le taux de change est figé sur chaque trade (ADR-013) ; le front n'effectue aucune conversion.
- **Bougies** : toute source passe par `CandleProvider`, le recalage par `alignCandles`, les faits par `computeMarketFacts`. Compte démo uniquement, aucun prix
  réel dans le dépôt ni dans les logs, et rien de redistribué (ADR-022).
- **Zod** : pas de `.default()` dans un schéma passé à `.partial()`, Zod 4 les appliquerait à chaque mise à jour.
- **Imports** : chemins relatifs avec extension `.js` (ESM NodeNext) ; `import type` pour les types (lint).
- **Commentaires** : expliquer le _pourquoi_, pas le _comment_. Jalons `// 1. …` dans les fichiers longs.

### Nommage

| Élément              | Convention                       | Exemple                       |
| -------------------- | -------------------------------- | ----------------------------- |
| Fichiers             | kebab-case + suffixe de rôle     | `auth.service.ts`             |
| Classes, types       | PascalCase                       | `AuthService`, `TradeMetrics` |
| Variables, fonctions | camelCase                        | `computeTradeMetrics`         |
| Constantes de module | SCREAMING_SNAKE_CASE             | `EXIT_REASONS`                |
| Tables, colonnes SQL | snake_case (auto via `casing`)   | `trading_days.session_date`   |
| Routes HTTP          | `/api/<ressource>` en kebab-case | `/api/trading-days`           |
| Composants Vue       | PascalCase                       | `ComingSoon.vue`              |
| Codes d'erreur API   | SCREAMING_SNAKE_CASE             | `INVALID_CREDENTIALS`         |

Langue : code et identifiants en **anglais**, textes affichés, commentaires et documentation en **français**.

### Base de données

- Toute modification du schéma : éditer `apps/api/src/db/schema/`, puis `pnpm db:generate` et **committer la migration**.
- Chaque table métier porte `user_id` (cascade à la suppression du compte) ; toute requête filtre dessus.
- Intégrité garantie **en base** (CHECK, UNIQUE, FK) en plus de la validation Zod.
- Référentiels (setups, émotions, actifs) : désactiver (`is_active = false`), ne pas supprimer s'ils sont utilisés.

### Front

- Pages **privées par défaut** ; une page publique déclare `definePageMeta({ public: true })`.
- Appels HTTP uniquement via `api` (`app/utils/api.ts`) et messages d'erreur via `apiErrorMessage`.
- Styles : variables de `assets/css/main.css` (couleurs, espacements) ; pas de couleur en dur.
- Texte : 15 px en courant (14 px sur portable, ADR-021), 13 px au minimum, tailles en `rem`. Petit texte : `var(--text-sm)`.
- Champs : `TimeInput` pour une heure, `<select class="input">` pour une liste (stylé via `appearance: base-select`). Pas de sélecteur natif d'heure.
- `localStorage` seulement pour une préférence d'affichage, lue avec `try`/`catch` : aucune donnée métier.
- Espacements : grille de 4 px, jetons `--space-*`. Retrait des cartes `--card-padding` (24 px, 16 px sur mobile), 24 px
  entre les sections, 16 px entre les tuiles. Contrôles `--control` (44 px) et `--control-sm` (34 px).
  Sur un écran bas à la souris (721 px de large ou plus, 1100 px de haut ou moins : portables), `main.css` resserre ces jetons
  et la base du texte (ADR-021) : jamais de valeur en dur, sinon la page échappe à ce mode. Une taille propre à ce mode
  (calendrier, cadran, plan) est un jeton de `:root` redéfini dans ce bloc, pas une seconde media query.
- Style Monolithe (ADR-016), police Inter Tight : classe `.surface` ou `.card` pour une surface. Pas de `backdrop-filter`. `--accent` pour le texte et les contours, `--accent-fill` pour les aplats sous `--accent-contrast`.
  Thème sombre : noir verdi, vert anglais, sauge, ivoire, jetons dans `main.css`. Toute nouvelle couleur doit tenir 4,5:1 sur une surface. Le fond animé est dans `AppBackground`, le reflet dans `useSurfaceLight`.

- Accessibilité (ADR-017) : un réglage passe par `usePreferences` et un attribut de `<html>`, traité dans `accessibility.css` en redéfinissant des jetons. Pour rester à l'échelle du texte (75 à 200 %) : largeurs de grille en `rem`, seuils de page en `@container page (… rem)` plutôt qu'en `@media`, rien en `position: fixed` dans `.content`. Toujours relire à 200 % en 390 px, à l'œil : les mesures de débordement ne voient pas tout.
- Un gain ou une perte passe par `.gain`, `.loss`, `.badge-gain`, `.badge-loss` : c'est là que se posent les symboles ▲ ▼ (`.no-signal` s'il y a déjà un symbole). Animation au JavaScript : consulter `useReducedMotion`.

- Graphiques : SVG redessiné à la largeur mesurée (`useChartNavigation`), sans bibliothèque (ADR-019), sauf les chandeliers de l'analyse (`MarketChart`, Lightweight Charts, ADR-023). Aplats en `--chart-gain` et `--chart-loss`, texte en jetons de texte, une vue tableau, et lecture au clavier par les flèches. Valider toute nouvelle couleur de graphique avec le validateur de palette.
- Filtres d'une liste de séances : `useJournalFilters`, portés par l'adresse.

### Sécurité (non négociable)

- Aucun secret dans le code ni dans Git : `.env` (ignoré), modèle dans `.env.example`.
- Pas de route d'inscription : comptes créés via `pnpm user:create`.
- Réponses de l'API en `Cache-Control: no-store`, et client `api` hors cache HTTP : données privées, et un cache verrouillé fait attendre 20 s.
- Ne jamais journaliser cookies, mots de passe ou jetons (redaction configurée dans `app.ts`).
- Toute nouvelle route privée : `onRequest: app.requireAuth` (avant la validation, sinon un anonyme reçoit
  des erreurs 400 détaillées) + filtre `user_id` dans le repository.

### API du journal

| Méthode et route                             | Rôle                                                         |
| -------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/referentials`                      | Actifs, setups, émotions de l'utilisateur                    |
| `POST`, `PATCH /api/instruments[/:id]`       | Créer, modifier, (dés)activer un actif                       |
| `POST`, `PATCH /api/{setups,emotions}[/:id]` | Idem pour setups et émotions                                 |
| `GET /api/days?from&to`                      | Historique (90 jours par défaut, 366 au maximum)             |
| `GET /api/journal`                           | Page Journal : filtres, pagination, totaux du filtre         |
| `GET /api/stats?…&timeZone`                  | Statistiques, mêmes filtres que le Journal                   |
| `GET`, `PUT /api/days/:date`                 | Séance : plan, bilan, trades et résumé calculé               |
| `POST /api/trades`                           | Créer un trade (crée la journée si besoin)                   |
| `GET /api/fx-rates?currency&date`            | Taux BCE en euros à cette date (`null` si indisponible)      |
| `PATCH`, `DELETE /api/trades/:id`            | Modifier (cohérence vérifiée sur l'état fusionné), supprimer |
| `GET /api/trades/:id/candles`                | Bougies recalées sur l'entrée et faits calculés (ADR-022)    |
| `GET /api/stats/market`                      | Erreurs récurrentes (signaux), mêmes filtres que les stats   |
| `GET`, `DELETE /api/trades/:id/review`       | Retour de Claude sur un trade (lecture, suppression)         |
| `POST /api/mcp`                              | Serveur MCP, jeton `Bearer` uniquement (ADR-024)             |
| `PATCH /api/profile`                         | Nom affiché                                                  |
| `PUT /api/profile/preferences`               | Réglages d'affichage et d'accessibilité, d'un bloc           |
| `POST /api/profile/email`                    | Changer l'e-mail (mot de passe requis, plafonné)             |
| `POST /api/profile/password`                 | Changer le mot de passe, révoque les autres sessions         |
| `GET /api/profile/security`                  | Dates du compte, nombre d'autres sessions                    |
| `DELETE /api/profile/sessions`               | Déconnecter les autres appareils                             |

Toute route privée : `onRequest: app.requireAuth` (authentification **avant** la validation), filtre
`user_id` dans le repository, et vérification que les références (actif, setup, émotion) appartiennent
à l'utilisateur. Les règles de cohérence d'un trade (`tradeConsistencyIssues`) sont dans `@tj/shared`,
appliquées à l'identique par le formulaire et par l'API.

## 5. Commandes

```bash
# Installation
pnpm install
cp .env.example .env              # puis adapter les valeurs

# Développement (Postgres en Docker, API + front en local avec rechargement)
pnpm db:up                        # Postgres sur 127.0.0.1:5432
pnpm db:migrate                   # applique les migrations
pnpm user:create                  # crée ton compte (interactif)
pnpm db:seed                      # compte de test et 6 mois de fausses données, réexécutable
pnpm mcp:token create <e-mail> "<nom>" # jeton du serveur MCP, affiché une fois (list, revoke <id>)
pnpm dev                          # API :3001 + front :3000 (proxy /api)

# Développement entièrement dans Docker (même rechargement, sur http://localhost:3000)
docker compose --profile dev up -d
docker compose --profile dev exec dev pnpm user:create
docker compose --profile dev exec dev pnpm db:seed
docker compose --profile dev restart dev   # après un changement de dépendances, de .env ou de nuxt.config.ts

# Qualité
pnpm typecheck
pnpm lint
pnpm test                         # nécessite Postgres (base journal_test, voir README)
pnpm format
pnpm format:check                 # contrôle seul, utilisé par la CI

# Base de données
pnpm db:generate                  # génère une migration après modification du schéma

# Stack complète comme en prod (Caddy + API + Postgres), sur http://localhost:8080
docker compose --profile app up --build
docker compose --profile app exec api node dist/cli/create-user.js
```

Production (détail dans [`docs/deploiement.md`](./docs/deploiement.md)) — l'app tourne sur la plateforme
**serveur**, décrite dans le dépôt [`plateforme`](#) :

```bash
# Sur le serveur, dans /srv/apps/journal-trading
docker compose -f deploy/compose.prod.yml --env-file deploy/.env up -d --build
sudo deploy/register.sh                   # après chaque déploiement (idempotent)

# Sur ton poste, avant tout commit de script
shellcheck -x deploy/*.sh deploy/backup.dump
```

Règles de déploiement : l'app respecte le contrat de la plateforme (`plateforme/docs/ajouter-une-app.md`) :
aucun port publié, alias `journal-trading-web` sur le réseau `edge`, base sur le réseau interne `app` ;
aucun secret dans Git (`deploy/.env`).

## 6. Feuille de route

| #   | Itération                     | Statut                                  |
| --- | ----------------------------- | --------------------------------------- |
| 1   | Fondations                    | ✅ Terminé                              |
| 2   | MVP journal                   | ✅ Terminé                              |
| 3   | Tableau de bord               | ✅ Terminé                              |
| 3b  | Analyse de marché et écran    | ✅ Terminé                              |
| 4   | Serveur MCP (bilan IA)        | ✅ Local (claude.ai à la mise en ligne) |
| 5   | Hébergement (plateforme) | 🟡 Prêt à déployer                      |
| 5b  | PWA (installable sur mobile)  | À la mise en ligne                      |
| 6   | CI                            | ✅ Terminé                              |
| 6b  | Import xStation, déploiement  | À faire                                 |

PWA (5b) : manifeste, icônes et service worker (module Nuxt dédié), à faire une fois le domaine en HTTPS
(condition d'installation sur téléphone). Pas d'app native : même code, aucune publication sur les stores.
