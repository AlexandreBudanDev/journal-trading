#!/usr/bin/env bash
# Chemins et commande compose communs aux scripts de déploiement.

# Dossier deploy/ réel, même si le script est appelé via un lien symbolique (hook de sauvegarde).
DEPLOY_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
readonly DEPLOY_DIR
# shellcheck disable=SC2034 # utilisé par les scripts qui sourcent ce fichier
readonly APP_NAME="journal-trading"
readonly ENV_FILE="${DEPLOY_DIR}/.env"

app_compose() {
  docker compose -f "${DEPLOY_DIR}/compose.prod.yml" --env-file "${ENV_FILE}" "$@"
}
