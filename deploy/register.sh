#!/usr/bin/env bash
# =============================================================================
# Enregistre journal-trading auprès de la plateforme (idempotent).
#   sudo /srv/apps/journal-trading/deploy/register.sh
#
# 1. Site Caddy  → $PLATFORM_CONF_DIR/caddy-sites/journal-trading.caddy, puis rechargement du frontal
# 2. Sauvegarde  → $PLATFORM_CONF_DIR/backup.d/journal-trading.dump (lien vers deploy/backup.dump)
#                  $PLATFORM_CONF_DIR/backup.d/journal-trading.paths (deploy/.env et deploy/secrets/, chiffrés)
# =============================================================================
set -Eeuo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

# Emplacements propres au serveur : à fournir en variables d'environnement si les valeurs par défaut ne conviennent pas.
readonly PLATFORM_CONF_DIR="${PLATFORM_CONF_DIR:-/etc/plateforme}"
readonly PLATFORM_DIR="${PLATFORM_DIR:-/srv/plateforme}"
readonly SITES_DIR="${PLATFORM_CONF_DIR}/caddy-sites"
readonly HOOKS_DIR="${PLATFORM_CONF_DIR}/backup.d"
readonly EDGE_COMPOSE="${PLATFORM_DIR}/edge/compose.yml"

log() { printf '==> %s\n' "$*"; }
fail() { printf 'Erreur : %s\n' "$*" >&2; exit 1; }

[[ ${EUID} -eq 0 ]] || fail "lancer avec sudo."
[[ -d "${SITES_DIR}" && -d "${HOOKS_DIR}" ]] || fail "${PLATFORM_CONF_DIR} incomplet (définir PLATFORM_CONF_DIR ?)."
[[ -r "${EDGE_COMPOSE}" ]] || fail "${EDGE_COMPOSE} introuvable (définir PLATFORM_DIR ?)."
[[ -r "${ENV_FILE}" ]] || fail "${ENV_FILE} introuvable (copier deploy/.env.example)."
for name in "${SECRET_NAMES[@]}"; do
  [[ -f "${SECRETS_DIR}/${name}" ]] || fail "${SECRETS_DIR}/${name} introuvable (voir docs/deploiement.md)."
done

JOURNAL_DOMAIN="$(sed -n 's/^JOURNAL_DOMAIN=//p' "${ENV_FILE}" | tail -1)"
[[ "${JOURNAL_DOMAIN}" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || fail "JOURNAL_DOMAIN invalide dans ${ENV_FILE}."

# 1. Site
log "Site ${JOURNAL_DOMAIN}"
cat > "${SITES_DIR}/${APP_NAME}.caddy" <<SITE
# Généré par ${DEPLOY_DIR}/register.sh — ne pas modifier à la main.
${JOURNAL_DOMAIN} {
	import site_defaults
	encode zstd gzip
	# Le conteneur web ajoute sa CSP et route /api vers l'API.
	reverse_proxy ${APP_NAME}-web:80
}
SITE
chmod 644 "${SITES_DIR}/${APP_NAME}.caddy"

# 2. Sauvegarde
log "Hooks de sauvegarde"
chmod 750 "${DEPLOY_DIR}/backup.dump"
ln -sfn "${DEPLOY_DIR}/backup.dump" "${HOOKS_DIR}/${APP_NAME}.dump"
# Dossier fermé, fichiers lisibles : l'API les lit sous l'utilisateur node du conteneur.
chmod 700 "${SECRETS_DIR}"
{
  echo "${ENV_FILE}"
  for name in "${SECRET_NAMES[@]}"; do
    chmod 644 "${SECRETS_DIR}/${name}"
    echo "${SECRETS_DIR}/${name}"
  done
} > "${HOOKS_DIR}/${APP_NAME}.paths"

# 3. Prise en compte par le frontal (s'il tourne déjà ; sinon au prochain démarrage)
if docker compose -f "${EDGE_COMPOSE}" ps --status running --services 2>/dev/null | grep -qx caddy; then
  log "Rechargement du frontal"
  docker compose -f "${EDGE_COMPOSE}" exec -T caddy caddy reload --config /etc/caddy/Caddyfile
else
  log "Frontal arrêté : le site sera pris en compte à son démarrage."
fi
log "journal-trading enregistré."
