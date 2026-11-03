#!/usr/bin/env bash
# Chemins et commande compose communs aux scripts de déploiement.

# Dossier deploy/ réel, même si le script est appelé via un lien symbolique (hook de sauvegarde).
DEPLOY_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
readonly DEPLOY_DIR
# shellcheck disable=SC2034 # utilisé par les scripts qui sourcent ce fichier
readonly APP_NAME="journal-trading"
readonly ENV_FILE="${DEPLOY_DIR}/.env"
# Secrets lus tels quels par l'API (fichiers montés), à l'abri de l'interprétation des « $ » par Compose.
# shellcheck disable=SC2034 # utilisés par les scripts qui sourcent ce fichier
readonly SECRETS_DIR="${DEPLOY_DIR}/secrets"
# shellcheck disable=SC2034
readonly SECRET_NAMES=(capital_api_key capital_identifier capital_api_password)

app_compose() {
  docker compose -f "${DEPLOY_DIR}/compose.prod.yml" --env-file "${ENV_FILE}" "$@"
}
