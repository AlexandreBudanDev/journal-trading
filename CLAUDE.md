# CLAUDE.md

Contexte complet du projet (stack, structure, conventions, commandes, feuille de route) :

@skills.md

Décisions d'architecture et leurs raisons : `architecture.md` (à lire avant toute refonte ou nouvelle dépendance).

## Méthode de travail attendue

- Plan court avant un changement non trivial ; itérations courtes ; signaler tout fichier impacté ailleurs.
- Typage strict, code commenté sur le « pourquoi », jalons `// 1. …` dans les fichiers longs.
- Avant de conclure : `pnpm lint`, `pnpm typecheck`, `pnpm test` (Postgres local requis, voir README),
  et vérification visuelle dans le navigateur pour toute modification d'interface (bureau + mobile 390 px).
- Branches : `main` (stable) et `develop` (intégration) ; chaque changement sur une branche dédiée issue de
  `develop`, fusionnée par PR dans `develop`, puis `develop` dans `main` à chaque étape stable.
- Mettre à jour `skills.md` / `architecture.md` dès qu'une convention, une commande ou une décision change.
- La CI (`.github/workflows/ci.yml`) contrôle aussi le format : `pnpm format:check` avant de pousser.
- Dépôt public : aucune adresse réelle, aucun détail d'hébergement ni secret dans le code, la doc ou les commits.
