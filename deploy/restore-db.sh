#!/usr/bin/env bash
# =============================================================================
# Restaure la base de production depuis un dump lu sur l'entrée standard.
#   sudo /srv/plateforme/backup/restore.sh dump journal-trading [instantané] \
#     | sudo /srv/apps/journal-trading/deploy/restore-db.sh --yes
#
# Remplace TOUTES les données actuelles. L'API est arrêtée pendant l'opération ;
# la restauration est atomique (--single-transaction) : en cas d'échec, rien n'est modifié.
# =============================================================================
set -Eeuo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
. "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

# Confirmation par option : l'entrée standard est occupée par le dump.
[[ "${1:-}" == "--yes" ]] || { sed -n '3,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 1; }
[[ ! -t 0 ]] || { echo "Erreur : aucun dump reçu sur l'entrée standard." >&2; exit 1; }

restart_api() { app_compose start api >/dev/null; }

echo "==> Arrêt de l'API"
app_compose stop api >/dev/null
trap restart_api EXIT

echo "==> Restauration de la base"
# shellcheck disable=SC2016 # variables évaluées dans le conteneur, pas sur l'hôte
app_compose exec -T db sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --single-transaction'

echo "==> Base restaurée, redémarrage de l'API"
