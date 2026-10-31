# Architecture

Décisions structurantes du projet, avec leur justification. Toute décision nouvelle ou remise en cause
s'ajoute ici (format court : contexte → décision → conséquences).

## Vue d'ensemble

```
                 Navigateur (PC / mobile)
                          │ HTTPS
                          ▼
│  edge (Caddy, TLS Let's Encrypt, HSTS)            │
│   ├── journal.<domaine> → web (Caddy, CSP)        │
│   │        ├── /        → fichiers statiques Nuxt │
│   │        └── /api/*   → api:3001 ── PostgreSQL  │
│  (itération 4) serveur MCP dans l'API ◄── Claude  │
└──────────────────────────────────────┼────────────┘
                                       ▼
```

Procédure de mise en production : [`docs/deploiement.md`](./docs/deploiement.md).

Front et API partagent **une seule origine** : pas de CORS, cookie de session `SameSite=Strict`.

## Modèle de données

```
users ─┬─< sessions
       ├─< setups        (référentiel)
       ├─< emotions      (référentiel)
       ├─< instruments   (référentiel, valeur du point)
       └─< trading_days ─< trades >─ instruments / setups / emotions
```

| Table                               | Rôle                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `users`                             | Compte (e-mail normalisé en minuscules, hash Argon2id)                              |
| `sessions`                          | Sessions actives ; stocke le **SHA-256** du jeton, jamais le jeton                  |
| `trading_days`                      | Une ligne par jour de séance : plan (contexte, limites, énergie) et bilan           |
| `trades`                            | Exécution (prix, stop, quantité, sortie, frais) + partie humaine (raison, émotion…) |
| `setups`, `emotions`, `instruments` | Listes propres à l'utilisateur, désactivables                                       |

Invariants garantis par la base : stop ≠ entrée, quantité > 0, frais ≥ 0, sortie complète ou absente
(prix et date ensemble), clôture après ouverture, énergie entre 1 et 5, une seule journée par date.

`trades.broker_reference` (unique par utilisateur) prépare le dédoublonnage du futur import xStation.

## Décisions

### ADR-001 — Monorepo pnpm avec package partagé

- **Contexte** : le front et l'API manipulent les mêmes notions (sens, raisons de sortie, schémas, calculs).
- **Décision** : `packages/shared` contient enums, schémas Zod et calculs ; consommé par les deux apps.
- **Conséquences** : une seule source de vérité, typage de bout en bout. `shared` doit être compilé avant
  les apps (géré par les scripts racine).

### ADR-002 — Métriques dérivées, jamais stockées

- **Décision** : risque (1R), résultat, R et espérance sont calculés par des fonctions pures de `@tj/shared`.
- **Pourquoi** : corriger un prix après coup ne laisse aucune valeur incohérente à resynchroniser ; logique testée unitairement.
- **Conséquence** : les statistiques se calculent à la lecture. Volume d'un trader individuel : négligeable.
  Si besoin plus tard, vue SQL ou cache, pas de colonne dénormalisée.

### ADR-003 — Nuxt en SPA servie en statique

- **Contexte** : application privée derrière une connexion, aucun besoin de SEO.
- **Décision** : `ssr: false`, `nuxt generate`, fichiers servis par Caddy.
- **Conséquences** : pas de serveur Node pour le front (un conteneur et une surface d'attaque en moins) ;
  même origine que l'API via Caddy. En dev, `nitro.devProxy` reproduit le routage `/api`.

### ADR-004 — Sessions en base plutôt que JWT

- **Décision** : jeton aléatoire 256 bits dans un cookie `httpOnly`, `SameSite=Strict`, `Secure` en prod
  (préfixe `__Host-`) ; seul son SHA-256 est stocké.
- **Pourquoi** : révocation immédiate (déconnexion, vol de session), aucun secret de signature à gérer,
  rien de lisible côté JavaScript (protection contre le vol par XSS).
- **Conséquence** : une requête SQL par appel authentifié, négligeable ici. Purge des sessions expirées toutes les 6 h.

### ADR-005 — Défenses de l'authentification

- Argon2id (paramètres OWASP) via `@node-rs/argon2`, précompilé (aucune toolchain C, Windows comme Alpine).
- Réponse identique et durée constante (hash factice) pour e-mail inconnu ou mauvais mot de passe : pas d'énumération de comptes.
- Limitation : 5 connexions/min/IP, 300 requêtes/min/IP globalement (`TRUST_PROXY=true` derrière Caddy).
- CSRF : `SameSite=Strict` + rejet des écritures dont l'en-tête `Origin` diffère de `APP_ORIGIN`.
- Aucune route d'inscription : création de compte en CLI uniquement.

### ADR-006 — CSP stricte avec empreintes calculées au build

- **Contexte** : Nuxt injecte des scripts inline (configuration, importmap).
- **Décision** : `apps/web/scripts/csp.mjs` calcule leurs SHA-256 après le build et génère l'en-tête CSP
  importé par Caddy. Aucun `'unsafe-inline'` pour les scripts.
- **Conséquence** : la CSP suit automatiquement chaque build.

### ADR-007 — Migrations appliquées au démarrage de l'API

- **Décision** : le conteneur API exécute `migrate` puis démarre.
- **Pourquoi** : une seule instance d'API ; déploiement en une commande.
- **À revoir** si l'API passe à plusieurs instances (migration en tâche dédiée).


- **Contexte** : GitLab demande 8 vCPU / 16 Go pour une installation sur une seule machine (base officielle).
  et ne jamais accéder au socket Docker de l'hôte. Détails à l'itération 5.

### ADR-009 — Bilan IA via un serveur MCP (itération 4)

- **Décision** : l'API exposera un serveur MCP en lecture seule (journées, trades, statistiques),
  authentifié par jeton dédié, connecté à Claude comme connecteur personnalisé.
- **Pourquoi** : bilan conversationnel sans coût d'API ni copier-coller ; données non modifiables par l'IA.


- **Conséquences** : sauvegardes hors site chez un second fournisseur (règle 3-2-1) pour quelques centimes ;


- **Dumps en flux** via `--stdin-from-command` : si le dump échoue, aucun instantané n'est enregistré.
  Un simple pipe enregistrait un fichier vide qui devenait « latest » (constaté en test).

### ADR-012 — Caddy frontal partagé + Caddy applicatif

- **Décision** : un Caddy `edge` termine le TLS pour tous les domaines du serveur et route par nom d'hôte ;
  le conteneur `web` garde son propre Caddy (statique, CSP, routage `/api`).
  ajouter un bloc dans `deploy/Caddyfile`.
- **IP client** : `edge` ne fait confiance à aucun en-tête entrant (il réécrit `X-Forwarded-For`) ; `web` fait
  confiance aux plages privées (le frontal). L'API (`TRUST_PROXY=true`) voit donc l'IP réelle, non falsifiable,
  pour la limitation des tentatives de connexion.

### ADR-013 — Debian 13 comme système hôte

- **Décision** : Debian 13.
  priment. Ubuntu 26.04 est encore jeune et change beaucoup de briques à la fois (`sudo-rs`, outils de base
  réécrits en Rust, noyau 7.0, avec des ralentissements de PostgreSQL signalés sans huge pages) ; Debian 13 est
  éprouvée, minimale, sans snap, et prise en charge officiellement par Docker.
- **Conséquences** : sécurité assurée jusqu'en août 2028 (LTS jusqu'en juin 2030), contre 2031 pour Ubuntu ;
  la mise à niveau vers Debian 14 est une opération courante sur un hôte qui ne fait tourner que des conteneurs.
