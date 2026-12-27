# Déploiement de journal-trading

L'application tourne en conteneurs, derrière un reverse proxy Caddy partagé qui termine le TLS. Elle ne publie
aucun port : le proxy la joint par le réseau Docker `edge`, qui doit exister avant le démarrage.

## Configurer et démarrer

```bash
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
nano deploy/.env      # JOURNAL_DOMAIN et POSTGRES_PASSWORD

docker compose -f deploy/compose.prod.yml --env-file deploy/.env up -d --build
sudo PLATFORM_CONF_DIR=… PLATFORM_DIR=… deploy/register.sh   # site Caddy et hooks de sauvegarde
```

Créer un compte :

```bash
docker compose -f deploy/compose.prod.yml --env-file deploy/.env exec api node dist/cli/create-user.js
```

Les migrations de base sont appliquées automatiquement au démarrage de l'API.

## Restaurer la base

`deploy/restore-db.sh --yes` lit un dump sur l'entrée standard et remplace toutes les données actuelles. L'API est
arrêtée pendant l'opération ; la restauration est atomique : en cas d'échec, la base reste intacte.
