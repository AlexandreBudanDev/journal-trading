# Architecture

Décisions structurantes du projet, avec leur justification. Toute décision nouvelle ou remise en cause
s'ajoute ici (format court : contexte → décision → conséquences).

## Vue d'ensemble

```
                 Navigateur (PC / mobile)
                          │ HTTPS
                          ▼
┌────────────── plateforme (dépôt plateforme) ───────────────┐
│  edge/caddy (TLS, HSTS)                                          │
│   └── journal.example.com ── réseau edge ──┐              │
│                                                   ▼              │
│  ┌──── journal-trading (/srv/apps/journal-trading) ────────────┐ │
│  │  web (Caddy, CSP)  ├── /       → fichiers statiques Nuxt     │ │
│  │                    └── /api/*  → api:3001 ── PostgreSQL      │ │
│  │  (itération 4) serveur MCP dans l'API ◄── Claude             │ │
│  └──────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────┘
```

Mise en production : [`docs/deploiement.md`](./docs/deploiement.md). La plateforme (serveur, frontal, forge,
sauvegardes) est décrite dans le dépôt [`plateforme`](#).

Front et API partagent **une seule origine** : pas de CORS, cookie de session `SameSite=Strict`.

## Modèle de données

```
users ─┬─< sessions
       ├─< setups        (référentiel)
       ├─< emotions      (référentiel)
       ├─< instruments   (référentiel, valeur du point)
       └─< trading_days ─< trades >─ instruments / setups / emotions

fx_rates (cache des taux BCE, commun à tous)
market_candles (cache des bougies de 5 minutes, commun à tous)
```

| Table                               | Rôle                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `users`                             | Compte (e-mail en minuscules, hash Argon2id, nom, préférences)                      |
| `sessions`                          | Sessions actives ; stocke le **SHA-256** du jeton, jamais le jeton                  |
| `trading_days`                      | Une ligne par jour de séance : plan (contexte, limites, énergie) et bilan           |
| `trades`                            | Exécution (prix, stop, quantité, sortie, frais) + partie humaine (raison, émotion…) |
| `setups`, `emotions`, `instruments` | Listes propres à l'utilisateur, désactivables                                       |
| `fx_rates`                          | Cache des taux BCE : donnée publique, sans `user_id`                                |
| `market_candles`                    | Cache des bougies de 5 minutes : journées passées avec un trade, sans `user_id`     |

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

### ADR-008 — (déplacée)

Hébergement, forge, sauvegardes et système hôte relèvent du serveur, pas de l'application : ces décisions
(anciennes ADR-008, 010 à 013) vivent désormais dans
[`plateforme/architecture.md`](#).

### ADR-024 — Serveur MCP : SDK officiel, sans état, jetons dédiés

- **Décision** : `POST /api/mcp` dans l'API (`modules/mcp/`), avec `@modelcontextprotocol/sdk` (MIT) en Streamable HTTP
  sans état : un serveur par requête, réponse JSON, rien en mémoire. Le SDK embarque Express et Hono, inutilisés ici :
  écrire le protocole à la main coûterait plus qu'une dépendance officielle maintenue.
- **Accès** : jeton `Bearer tj_…` créé par `pnpm mcp:token create` (aucune route web), stocké en SHA-256 comme les sessions,
  révocable, date de dernier usage. Le cookie n'ouvre pas le MCP, le jeton n'ouvre pas l'app. `authorization` masqué
  dans les logs.
- **Outils** : lecture (séances, trade, faits de marché, statistiques, erreurs récurrentes, référentiels) et une
  écriture, `save_trade_review`, dans `trade_reviews` (un retour par trade, remplacé à chaque appel). Aucune bougie ni
  ATR absolu n'en sort (ADR-022). Prompt `bilan_seance`.
- **Retour visible** : texte, verdicts par aspect et au plus 8 annotations (niveau, repère, zone), en prix ou en R depuis
  l'entrée, refusées hors de la fenêtre du graphique. L'écran d'analyse les dessine et permet de supprimer le retour.
- **Conséquences** : utilisable en local dans Claude Code dès maintenant ; le connecteur claude.ai attend la mise en
  ligne et le choix OAuth ou jeton (ADR-009).

### ADR-009 — Bilan IA via un serveur MCP (itération 4)

- **Décision** : l'API exposera un serveur MCP authentifié par jeton dédié, connecté à Claude comme connecteur
  personnalisé. Lecture des journées, trades et statistiques ; une seule écriture, `save_trade_review`, pour ses retours.
- **Pourquoi** : bilan conversationnel sans coût d'API ni copier-coller. Claude n'écrit que dans une table à part, affichée
  comme venant de lui sur l'écran d'analyse : il ne peut modifier ni trade, ni plan, ni bilan.
- **Authentification** : OAuth est le mode standard des connecteurs de claude.ai ; le jeton fixe passe par une option en
  bêta, réservée à certaines organisations. Choix à trancher à la mise en ligne, le jeton suffit pour Claude Code.

### ADR-010 — Déploiement sur la plateforme

- **Décision** : l'app ne contient que ce qui lui appartient (images, `compose.prod.yml`, base) et se branche
  sur la plateforme via son contrat : service `web` sur le réseau partagé `edge` (alias `journal-trading-web`),
  site Caddy et hooks de sauvegarde écrits par `deploy/register.sh`.
- **Sauvegarde** : `deploy/backup.dump` (pg_dump au format custom sur stdout) et `deploy/.env` (secrets) ;
  restauration par `deploy/restore-db.sh`, atomique, API arrêtée pendant l'opération.
- **Conséquences** : l'app ne publie aucun port et n'embarque ni TLS ni forge ; elle suppose la plateforme
  démarrée (réseau `edge`). En local, `compose.yml` reste autonome.

### ADR-023 — Graphique de marché : Lightweight Charts

- **Contexte** : ADR-019 dessine les graphiques en SVG, sans bibliothèque. Un graphique en chandeliers sur des centaines de
  bougies demande zoom, défilement, réticule et lignes de prix : trop de code à écrire et à maintenir.
- **Décision** : `lightweight-charts` (TradingView, Apache 2.0), pour ce seul graphique (`MarketChart`). Chargée à la
  demande, sur la page d'analyse uniquement. Aucune requête réseau ni `eval` : la CSP ne change pas. Couleurs lues dans les
  jetons, et relues quand un réglage d'affichage change.
- **Licence** : mention TradingView et lien vers tradingview.com sur la page de connexion, publique ; le logo dans le
  graphique est donc retiré.
- **Accessibilité** : flèches et Début/Fin parcourent les bougies, lues dans une zone `aria-live` ; les faits sont aussi
  écrits en phrases sous le graphique.
- **Conséquences** : les autres graphiques restent en SVG. Environ 190 Ko non compressés, seulement sur cette page.

### ADR-022 — Bougies de marché : Capital.com, compte démo

- **Contexte** : l'analyse d'une lecture de marché exige le prix autour de chaque trade. XTB n'a pas d'API, et les offres
  gratuites comparées n'ont pas de 5 minutes sur l'or, l'argent et le pétrole (ou ne le confirment pas). Dukascopy interdit
  tout accès automatisé sans accord écrit. L'API OANDA exclut OANDA TMS, l'entité européenne.
- **Décision** : `GET /api/trades/:id/candles` lit les bougies de 5 minutes d'un compte démo Capital.com, reliées à l'actif
  par `instruments.market_symbol`. Prix milieu, recalés trade par trade sur le prix d'entrée (`alignCandles`, `@tj/shared`) :
  mesuré sur de vrais trades, 0,03 % d'écart moyen sur l'or, et un décalage de 0,2 à 0,3 % sur le Brent. Au-delà de 0,5 %, ou
  sans bougie à l'entrée, le résultat est marqué peu fiable.
- **Cache** : `market_candles`, par journée UTC, sans `user_id` comme `fx_rates`. Seules les journées terminées qui portent
  un trade y entrent, marquées complètes dans `market_candle_days` (même vides : un jour sans marché n'est jamais
  redemandé). Rien n'est stocké au-delà du besoin.
- **Synthèse** : `GET /api/stats/market` (mêmes filtres que les statistiques) agrège les signaux de chaque trade clôturé
  (`summarizeMarketSignals`) : fréquence et écart de R moyen avec les autres trades, une corrélation et non une cause.
  Au plus 40 journées demandées à la source par appel, des trades les plus récents aux plus anciens : la page enchaîne
  les appels tant que l'analyse progresse.
- **Secrets** : en production, fichiers montés en secrets Docker (`CAPITAL_*_FILE`), lus tels quels. Une variable passée
  par Compose aurait vu son « $ » interprété et le secret tronqué sans erreur ; le fichier n'est pas non plus visible dans
  `docker inspect`. En local, `.env` est lu par Node sans interprétation.
- **Sécurité** : Capital.com n'a pas de clé en lecture seule. Adresse démo en dur, pas de clé de compte réel, et le code
  n'appelle que la session et les prix. Leur serveur MCP n'est pas branché : il expose aussi le trading.
- **Conditions** : la clause 8.25 réserve les données de marché aux « propres activités de trading », sans redistribution.
  Question posée au support pour ce journal privé et pour l'envoi à un assistant IA. Sans réponse, Claude ne reçoit que des
  faits calculés, pas de prix bruts. Aucune vraie bougie dans le dépôt : `db:seed` génère les siennes (`DEMO_*`).
- **Faits** : `computeMarketFacts` (`@tj/shared`) sépare strictement l'avant et l'après : « avant » n'utilise que des bougies
  clôturées à l'entrée, pour ne pas juger une décision avec une information absente à ce moment. Seuils en ATR, pas en
  points : ils valent pour l'or comme pour le pétrole. Aucun fait sur des bougies peu fiables. En 5 minutes, l'ordre interne
  d'une bougie est inconnu : si elle touche le stop et l'objectif, le stop passe d'abord, pour ne pas accuser à tort.
- **Robustesse** : une session Capital.com partagée entre requêtes simultanées (une seule ouverture par seconde acceptée) ;
  la veille du trade n'est que du contexte, son absence n'empêche pas l'analyse ; toute panne est journalisée, sans secret.
- **Conséquences** : facultatif, sans identifiants l'app tourne sans graphique. Une panne renvoie `unavailable`, jamais une
  erreur. Une nouvelle dépendance réseau, sans dépendance de code. La clé expire après un an par défaut.

### ADR-021 — Densité resserrée sur écran de portable

- **Contexte** : à 1440 × 900 (MacBook), l'app paraissait surdimensionnée : 1398 px de haut pour la séance,
  2324 px pour les statistiques. Il manque de la hauteur, pas de la largeur.
- **Décision** : une seule media query, à partir de 721 px de large, jusqu'à 1100 px de haut, à la souris,
  passe la base du texte à 14 px et redéfinit les jetons (`--space-*`, `--control`, `--row-height`). La hauteur
  décide, car c'est elle qui distingue un portable d'un grand écran. Les espacements seuls ne suffisaient pas :
  le calendrier, le cadran et les graphiques sont en `rem`. `--text-sm` garde le petit texte à 13 px, le minimum
  du projet. Courbe et barres des statistiques passent à 15 et 11 rem sur tous les écrans.
- **Page Aujourd'hui** : la colonne calendrier et sessions ne défile plus sur elle-même. Elle doit tenir entière,
  donc cases de calendrier et cadran réduits par jetons, et cadre de la séance sur deux colonnes.
- **Dézoom** : 75, 80 et 90 % s'ajoutent aux tailles du profil. En mode portable, les contrôles suivent le texte
  (`--shrink`) ; sur grand écran, seul ce qui est en `rem` réduit. Les retraits (`--space-*`) ne réduisent jamais :
  le contour intérieur des surfaces reste à 6 px, et un retrait réduit y collait le texte. Ces tailles passent sous
  13 px : c'est un choix explicite de la personne, le réglage par défaut reste à 13 px minimum.
- **Conséquences** : toutes les pages suivent sans retouche (1018 et 1867 px en 1512 × 760). Les contrôles restent
  indexés sur le `rem`, donc l'agrandissement du texte reste valable. Le tactile garde ses cibles de 44 px. La
  densité change si la hauteur de la fenêtre franchit le seuil.

### ADR-020 — Développement dans Docker par le profil `dev`

- **Contexte** : la stack `app` reproduit la prod, donc chaque changement de code demande une reconstruction.
- **Décision** : un service unique lance `pnpm dev` dans l'image Node officielle, code monté depuis le poste.
  `node_modules` et `.nuxt` vivent dans des volumes, car les modules natifs diffèrent entre macOS et Linux.
- **Conséquences** : aucune image ni commande à maintenir en plus. Le profil `dev` ne remplace pas `app`, seule
  à valider le build statique et la CSP. La base est commune aux deux profils.

### ADR-019 — Tableau de bord : calculs partagés et graphiques en SVG

- **Calculs** : `computeStatistics` dans `@tj/shared`, fonction pure testée. Les statistiques restent dérivées, jamais stockées. Elle reçoit les trades retenus par les mêmes filtres que le Journal (`selectDays` du service, `useJournalFilters` côté front) : une seule définition d'un filtre.
- **Conventions de calcul** : seuls les trades clôturés comptent. La courbe suit l'ordre des sorties, quand le résultat tombe. La baisse maximale compte le départ comme premier sommet. Le profit factor vaut null sans perte. L'histogramme est centré sur les demi-R : un stop à -1,02R, frais compris, tombe dans la classe « -1 ».
- **Fuseau** : l'heure d'entrée se lit dans le fuseau du navigateur, envoyé à l'API. Le jour de la semaine vient de la date de séance, sans fuseau.
- **Pas de bibliothèque de graphiques** : quatre formes simples en SVG (`StatsEquityChart`, `StatsBars`, `StatsHeatmap`, barres du découpage). Aucune dépendance, aucun script de plus à autoriser par la CSP, et le rendu suit nativement les jetons, donc thèmes et daltonisme. Le SVG est redessiné à sa largeur mesurée plutôt qu'étiré : le texte garde sa taille, y compris à 200 %.
- **Couleurs** : `--chart-gain` et `--chart-loss` (vert d'eau et orange brûlé) pour les aplats. Sauge et terre cuite conviennent à du texte signé, mais échouent au validateur en surface (ΔE 9,5 en vision normale, 3,6 en deutéranopie) ; la nouvelle paire passe tous les contrôles (ΔE 24,6 et 11). Les palettes de daltonisme les remplacent.
- **Accessibilité** : un seul arrêt de tabulation par graphique, puis les flèches pour lire ce que la souris lit au survol. Le sens se lit à la position autant qu'à la couleur. Chaque graphique a sa vue tableau, sauf la carte annuelle, dont le détail est dans le Journal.
- **Petits échantillons** : sous 10 trades, le découpage l'indique : une espérance sur 4 trades n'apprend rien.

### ADR-018 — Page Journal : filtres et pagination côté API

- **Route dédiée** : `GET /api/journal`, sans limite de période, à côté de `/api/days`, qui reste bornée à un an pour le calendrier.
- **Portée des filtres** : actif, setup, émotion, sens et plan portent sur les trades. Le résultat d'une séance ne compte alors que les trades retenus, pour répondre à « que me rapporte cet actif ? ». Les limites restent jugées sur la séance entière, et la page le signale. Résultat, limites et notes portent sur la séance.
- **Calcul dans le service, pas en SQL** : les métriques ne sont pas stockées (valeurs dérivées). L'historique complet de l'utilisateur est chargé à chaque requête, acceptable pour quelques milliers de trades d'un seul compte. Les totaux couvrent tout le filtre, pas la page affichée.
- **État dans l'adresse** : le retour depuis une séance retrouve la même page, et une vue se garde en favori. La période y figure par son nom (`90d`), pas en dates, pour rester valable plus tard.
- **Écarté pour l'instant** : dates libres. Elles demanderaient un sélecteur de date au style du thème, le sélecteur natif ayant été refusé.

### ADR-017 — Profil, préférences du compte et accessibilité

- **Préférences** : un seul document `users.preferences` (jsonb), lu et écrit d'un bloc, sans requête dessus : une colonne par réglage aurait imposé une migration à chaque ajout. Le schéma et les défauts sont dans `@tj/shared` ; `normalizePreferences` relit clé par clé, si bien qu'un réglage retiré ne fait jamais échouer une connexion.
- **Application** : `preferenceAttributes` traduit les réglages en attributs de `<html>`, exploités par `accessibility.css`, qui redéfinit surtout des jetons. Les composants n'ont donc rien à savoir, et les valeurs par défaut ne posent aucun attribut. Un script inline de `nuxt.config.ts` reprend ces attributs du `localStorage` avant le premier rendu : une personne malvoyante ne voit pas passer la page en petit texte. Son empreinte entre dans la CSP comme les autres (ADR-006).
- **Synchronisation** : effet immédiat, enregistrement 300 ms plus tard ; le serveur fait foi à la connexion, sauf changement local en attente. Les réglages valent donc sur tous les appareils, y compris la vue des sessions, qui quitte le `localStorage` dédié de l'ADR-015.
- **Système** : un souhait du système (mouvement, contraste, transparence) s'ajoute au réglage et ne se contredit pas ; l'interrupteur s'affiche actif et verrouillé.
- **Taille du texte** : de 75 à 200 % (WCAG 1.4.4 vers le haut, dézoom vers le bas), par un multiplicateur de la taille racine. Une media query en px ne voit pas ce changement : les seuils des pages deviennent des requêtes de conteneur en rem sur `.content` (`container: page`), et les largeurs fixes des grilles passent en rem. À 150 % et plus, la barre passe à la ligne et cesse de coller en haut. Rien en `position: fixed` dans `.content` : un conteneur de requête peut en capter le repère (le message d'enregistrement du profil passe par `Teleport`).
- **Daltonisme** : palettes de gains et pertes dédiées, avec symboles ▲ ▼ forcés, car la couleur seule n'y suffit pas. Vérification par simulation (matrices de Machado 2009, sévérité 100 %) : l'écart ΔE entre gain et perte tombe à 7-8 en protanopie et deutéranopie avec la palette d'origine, et passe à 93-100 avec le bleu et l'orange ; en tritanopie, 103 avec le turquoise et le rose. Tous au moins à 7,6:1 sur les cartes. En achromatopsie, toute teinte disparaît et clarté plus symbole portent l'information.
- **Polices de lecture** : Atkinson Hyperlegible et OpenDyslexic (`@fontsource`, licence OFL), hébergées avec l'app ; le navigateur ne les télécharge que si le réglage les utilise.
- **Mot de passe** : changement et révocation des autres sessions dans une même transaction, pour chasser quiconque l'aurait volé. Un mot de passe erroné répond 400 et non 401 : la session reste valide. Les routes qui testent un mot de passe ont le plafond de la connexion. Pas de suppression de compte depuis l'app : sans inscription, elle ne se rattraperait pas.
- **Écarté** : liste détaillée des appareils (il faudrait stocker et analyser le User-Agent pour un seul utilisateur), photo de profil (téléversement et stockage pour un simple monogramme).

### ADR-016 — Direction Monolithe : noir, vert anglais et fond animé

- **Décision** : l'interface repart de zéro. Direction choisie sur prototype interactif parmi six, inspirée de Skiper UI : noir légèrement vert, vert anglais pour les aplats, sauge pour les gains et le texte d'accent, ivoire pour le texte. Remplace le verre et le fond image des ADR-014 et ADR-015 ; leurs décisions sur les sessions, les listes et l'heure restent valables.
- **Surfaces** : double contour fin (`.surface`, `.card`), sans flou ni reflet de verre. Aucun `backdrop-filter` : plusieurs voisins faisaient apparaître des bandes sombres au survol. Le fond déjà flouté, devenu inutile, disparaît avec eux.
- **Fond animé** : `AppBackground`, un canevas de rubans à trois profondeurs. Rien à charger, et il suit souris et défilement avec de l'inertie. Immobile si l'utilisateur demande moins de mouvement, en pause dans un onglet masqué, allégé sur petit écran. Environ 30 images par seconde au repos, pleine fréquence pendant un geste, l'outil restant ouvert des heures. Il ne pèse pas sur la fluidité mesurée.
- **Reflet et inclinaison** : `useSurfaceLight`, un écouteur unique délégué. Toutes les surfaces ont le reflet, seules les tuiles s'inclinent : un formulaire penché se lit et se remplit mal.
- **Police** : Inter Tight (`@fontsource-variable/inter-tight`, licence OFL), hébergée avec l'app. Remplace Plus Jakarta Sans, dont l'espacement spécifique est retiré.
- **Barre** : capsule centrée de 1120 px au plus, opaque, sous laquelle le contenu défile. Le compte y tient en un monogramme qui ouvre `/profil`, plutôt que l'e-mail en toutes lettres.

### ADR-015 — Verre liquide et police Plus Jakarta Sans

- **Sessions de trading** : l'utilisateur trade des CFD, le module affiche donc les sessions (Tokyo 09:00-18:00, Londres, Paris et New York 08:00-17:00, en heure locale) et non l'ouverture des Bourses actions. Horaires d'usage, sans source officielle unique : Paris suit la session européenne et n'a pas de session propre. Horaires locaux et fuseaux IANA dans `@tj/shared` (`sessions.ts`, testé) : l'Europe et les États-Unis ne changent pas d'heure aux mêmes dates. Une session revient tous les jours, week-end compris : c'est un créneau de la journée, pas une Bourse qui ferme.
- **Trois vues des sessions** : cadran, horloges et résumé, au choix via un bouton ; le choix reste dans le navigateur (`localStorage`), simple préférence d'affichage. L'activité par heure et le pic sont calculés dans `sessions.ts`.
- **Colonne de la séance** : à partir de 1100 px, calendrier et sessions tiennent dans la fenêtre et restent fixes (`sticky`). Une fenêtre très basse fait défiler la colonne sur elle-même. Mobile inchangé.
- **Fond noir** : [rubans 3D d'Andrew Kliatskyi sur Unsplash](https://unsplash.com/photos/curved-black-ribbons-with-highlights-7og8GybWcZw), licence Unsplash (gratuite, crédit non obligatoire), choisi après essai de huit rendus derrière l'app. Hébergé avec l'app, en 4K (3840 × 2160, WebP haute qualité avec micro-bruit) : sur une image à 83 % sombre, une compression forte se voit en escaliers et en pavés. Thème sombre partout, texte clair.
- **Palette** : noir `#0a0908`, ardoise `#22333b`, brun `#5e503f`, sable `#c6ac8f`, crème `#eae0d5`. Cartes brunes plutôt qu'ardoise pour garder l'esprit bureau : le sable y tombe à 3,6:1, le texte secondaire reste donc crème. Gains, pertes et alertes gardent leurs couleurs.
- **Verre brun** : lames à 60-78 % d'opacité, assez translucides pour laisser lire les rubans derrière, flou modéré pour laisser deviner le fond, reflets sur les bords, lumière interne, champs creusés. Accent sable. Pas de réfraction : le filtre SVG en `backdrop-filter` n'a pas résolu les
  bandes sombres au survol. Là où l'on survole, cartes et tuiles affichent un fond déjà flouté (`fond-rubans-flou.webp`,
  `background-attachment: fixed`) : plusieurs `backdrop-filter` voisins étendent la zone redessinée de l'un à l'autre,
  et Chromium coupe le flou d'une carte à la limite de cette zone. La fenêtre modale suit le même principe, sans flou sur son arrière-plan. Rien ne défile derrière une fenêtre ou une liste ouverte. Seule la barre, sous laquelle le contenu défile,
  garde le flou en direct ; les écrans tactiles aussi, rien ne s'y survole. Le critère est donc le survol, pas la largeur. Ombre des cartes limitée pour ne pas passer sous la barre. Le fond déjà flouté est l'image floutée, la teinte vient de `--surface`.
- **Plus Jakarta Sans** (`@fontsource-variable/plus-jakarta-sans`, licence OFL) : choisie sur planche comparative, chiffres
  alignés vérifiés (DM Sans écartée pour cela). La police système varie trop d'un poste à l'autre. Hébergée avec
  l'app : pas d'appel externe, CSP inchangée. Texte courant en graisse 500 pour bien ressortir sur le verre.
- **Listes et heures** : `<select>` conservé et stylé via `appearance: base-select` (Chromium), le clavier et l'accessibilité restent natifs, les autres navigateurs gardent leur liste. Le sélecteur d'heure natif ne se stylise pas : `TimeInput` garde la saisie au clavier et le remplace par un `popover` positionné en CSS, sauf sur écran tactile, où la roue native reste.
- **Boutons** : goutte sable pour l'action principale, seule couleur claire sur le brun et l'ardoise, distincte des gains et des pertes, goutte claire pour le reste ; même forme que
  les champs. Retenus sur planche comparative.
- **Plan** : analyse à gauche, cadre chiffré à droite (limites, énergie, état d'esprit), via `side` sur `DayField`.

### ADR-014 — Interface en verre clair sur un fond de courbes 3D

> Fond et thème remplacés depuis : voir ADR-015.

- **Décision** : surfaces translucides floutées (`backdrop-filter`) au-dessus d'une image fixe de courbes 3D bleu
  glacier. Thème clair uniquement, accent bleu profond. Une ambiance calme : un fond sombre et saturé tendait la
  lecture, alors que l'outil sert à prendre du recul sur ses trades.
- **Image** : [Pawel Czerwinski sur Unsplash](https://unsplash.com/photos/Slf8QxaFIWw), licence Unsplash (gratuite,
  crédit non obligatoire). Hébergée avec l'app : pas d'appel externe, donc CSP inchangée.
- **Image fixe plutôt que 3D en direct** : environ 100 Ko en WebP, 13 Ko en cadrage mobile, aucune dépendance.
- **Fond fixe** : l'image ne bouge pas au défilement, seul le contenu défile.
- **Lisibilité** : un voile clair adoucit l'image. Contraste d'au moins 4,5:1 mesuré sur les pixels réels, à
  l'endroit le plus sombre, sous une carte comme directement sur le fond.
- **Replis** : surfaces opaques si `backdrop-filter` est absent ou si l'utilisateur demande moins de transparence.

### ADR-013 — Actifs multi-devises, restitution en euros

- **Contexte** : une valeur du point saisie en euros est fausse dès que le taux bouge, et XTB donne la taille
  du contrat dans la devise de l'actif (GOLD : 100 $ par lot).
- **Décision** : chaque actif porte sa devise et sa valeur du point dans cette devise. Chaque trade fige un
  `fx_rate` (euros pour 1 unité) ; les métriques le multiplient, les frais restent en euros.
- **Taux figé** : c'est une donnée d'origine, comme un prix, donc compatible avec ADR-002. Recalculer au cours
  du jour ferait bouger tout l'historique.
- **Source** : taux de référence BCE, API officielle sans clé (`data-api.ecb.europa.eu`), un taux par jour ouvré
  publié vers 16 h ; le jour retenu est celui de la clôture, ou de l'entrée tant que le trade est ouvert.
- **Pannes** : cache `fx_rates`, puis dernier taux connu ; sans aucun taux, saisie manuelle obligatoire. Un
  taux manuel prime et reste figé tant qu'il n'est pas retiré. La date du taux est affichée dans le formulaire.
- **Changer la devise d'un actif** reconvertit ses trades dans la même transaction, ou n'applique rien.
- **Conséquences** : l'API appelle un service externe (lecture seule, aucune donnée personnelle envoyée, délai
  de 5 s). Résultats proches de xStation, pas identiques au centime : XTB applique son propre taux à la clôture.

### ADR-012 — Intégration continue sur GitHub Actions

- **Décision** : un seul workflow (`.github/workflows/ci.yml`) sur chaque PR et chaque push vers `main` et
  `develop` : format, lint, typage, tests sur un vrai Postgres 16, build, shellcheck. Mêmes commandes qu'en local.
- **Sécurité** : jeton en lecture seule, aucun secret, identifiants Postgres jetables, actions épinglées
  par empreinte de commit.
- **Conséquence** : pas de déploiement automatique pour l'instant ; il attend la mise en ligne sur serveur.

### ADR-011 — API du journal : cohérence partagée, métriques à la lecture, isolation

- **Cohérence d'un trade** (stop du côté perdant, objectif du côté gagnant, sortie complète, sortie après
  l'entrée) : une seule fonction, `tradeConsistencyIssues` dans `@tj/shared`, appliquée par le formulaire avant
  envoi et par l'API. En mise à jour partielle, l'API la vérifie sur **l'état fusionné** (un correctif valide
  isolément peut rendre le trade incohérent, ex. inverser le sens sans déplacer le stop).
- **Métriques** (risque, R, résultat, résumé de séance, respect des limites du plan) calculées à chaque lecture
  depuis `@tj/shared` (ADR-002), jamais stockées.
- **Isolation** : chaque requête filtre par utilisateur ; un trade ne peut référencer que les actifs, setups et
  émotions de son utilisateur (sinon 400 « inconnu ») ; un trade d'un autre utilisateur répond 404.
- **Authentification avant validation** (`onRequest`) : un visiteur anonyme reçoit 401, jamais le détail des
  règles de validation.
- **Ergonomie défensive** : aucun actif n'est présélectionné quand plusieurs existent, et la valeur du point
  s'affiche dans l'aperçu du risque. Constaté en test : une présélection alphabétique choisissait EURUSD
  (1 point = 100 000 €) et affichait un risque de 1,5 M€ sans que rien ne le signale.
