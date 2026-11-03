# Journal de trading

Journal de trading personnel, auto-hébergé : plan de séance, trades, bilan et statistiques en R.
Nuxt 4 · Fastify 5 · PostgreSQL 16 · Drizzle · Docker · Caddy.

- Contexte, conventions et commandes : [`skills.md`](./skills.md)
- Architecture et décisions : [`architecture.md`](./architecture.md)
- Mise en production sur la plateforme ([`plateforme`](#)) : [`docs/deploiement.md`](./docs/deploiement.md)

## Démarrage rapide

Prérequis : Node 22+, pnpm (`corepack enable`), Docker Desktop.

```bash
pnpm install
cp .env.example .env
pnpm db:up            # Postgres en Docker
pnpm db:migrate
pnpm user:create      # ton compte (mot de passe de 12 caractères minimum)
pnpm dev              # http://localhost:3000
```

Pour tester sans saisir de données, `pnpm db:seed` crée le compte `demo@journal.test` avec six mois de fausses
séances. Sa première exécution ajoute le mot de passe à `.env` (`SEED_USER_PASSWORD`). La commande se relance à
volonté : seul ce compte est recréé, avec des dates recalées sur aujourd'hui (ses sessions ouvertes sont fermées).
Elle est refusée en production.

## Claude (serveur MCP)

Claude lit ton journal et enregistre son retour sur chaque trade, affiché sur l'écran d'analyse (ADR-024). Pour le
brancher à Claude Code, en local :

```bash
pnpm mcp:token create ton@email.fr "Claude Code"     # le jeton ne s'affiche qu'une fois
claude mcp add --transport http journal http://localhost:3000/api/mcp --header "Authorization: Bearer <jeton>"
```

Pour que Claude Code ne demande pas l'autorisation à chaque outil, ajoute les outils du journal à
`permissions.allow` de `.claude/settings.local.json` (non versionné), par exemple `"mcp__journal__save_trade_review"`.
Le serveur indique déjà à Claude d'enregistrer ses retours sans te demander de confirmation.

Garde la portée par défaut (locale) : `--scope project` écrirait le jeton dans `.mcp.json`, donc dans Git. Puis, dans
Claude Code : « fais le bilan de ma séance du 30/10 », ou le prompt `bilan_seance`. Révocation :
`pnpm mcp:token list ton@email.fr`, puis `pnpm mcp:token revoke ton@email.fr <id>`.

## Tests

Les tests d'intégration de l'API tournent sur une vraie base `journal_test` (créée une fois) :

```bash
docker compose exec db psql -U journal -d journal -c "CREATE DATABASE journal_test"
TEST_DATABASE_URL=postgres://journal:<mot de passe>@localhost:5432/journal_test pnpm test
```

Par défaut, l'URL de test est `postgres://journal:journal@localhost:5432/journal_test`.

## Développement dans Docker

API et front avec rechargement automatique, sans Node ni pnpm sur le poste (`.env` requis) :

```bash
docker compose --profile dev up -d                    # http://localhost:3000
docker compose --profile dev exec dev pnpm user:create # créer le compte
docker compose --profile dev logs -f dev              # suivre les logs
docker compose --profile dev down                     # arrêter (la base est conservée)
```

Les dépendances se mettent à jour au démarrage : après un changement de `pnpm-lock.yaml`, relancer `dev` avec
`docker compose --profile dev restart dev`. Une modification de `.env` ou de `nuxt.config.ts` demande aussi ce
redémarrage.

## Stack complète en local

```bash
docker compose --profile app up --build                                 # http://localhost:8080
docker compose --profile app exec api node dist/cli/create-user.js      # créer le compte
```
