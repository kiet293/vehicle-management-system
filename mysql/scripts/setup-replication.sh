#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# MySQL 8.0 Master-Slave (GTID) Replication Setup & Sync Script
# Usage:
#   ./mysql/scripts/setup-replication.sh           # Configure only if not running
#   ./mysql/scripts/setup-replication.sh --force   # Re-sync Slave from Master
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
FORCE_RESYNC=false

if [[ "${1:-}" == "--force" ]]; then
  FORCE_RESYNC=true
fi

# Load .env if available
if [[ -f "${PROJECT_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${PROJECT_DIR}/.env"
  set +a
fi

MASTER_CONTAINER="${MYSQL_MASTER_CONTAINER:-vms-mysql}"
SLAVE_CONTAINER="${MYSQL_SLAVE_CONTAINER:-vms-mysql-slave}"
SOURCE_HOST="${MYSQL_SOURCE_HOST:-mysql}"
ROOT_PASS="${MYSQL_ROOT_PASSWORD:-rootpassword}"
APP_USER="${DB_USERNAME:-vms_user}"
REPL_USER="${MYSQL_REPL_USER:-repl_user}"
REPL_PASS="${MYSQL_REPL_PASSWORD:-repl_password}"
DATABASES="user_db vehicle_db cost_db report_db email_db"

mysql_exec() {
  local container="$1"
  shift
  docker exec -e MYSQL_PWD="${ROOT_PASS}" "${container}" mysql -h 127.0.0.1 -uroot "$@"
}

mysql_exec_i() {
  local container="$1"
  shift
  docker exec -i -e MYSQL_PWD="${ROOT_PASS}" "${container}" mysql -h 127.0.0.1 -uroot "$@"
}

wait_for_mysql() {
  local container="$1"
  local max_attempts="${2:-45}"
  echo "[*] Waiting for ${container} (TCP 127.0.0.1:3306) to be ready..."
  for i in $(seq 1 "${max_attempts}"); do
    if mysql_exec "${container}" -Nse "SELECT 1;" >/dev/null 2>&1; then
      echo "[+] ${container} is ready."
      return 0
    fi
    sleep 2
  done
  echo "[!] Timed out waiting for ${container}. Recent container logs:" >&2
  docker logs --tail 25 "${container}" >&2 || true
  return 1
}

wait_for_mysql "${MASTER_CONTAINER}" 45

if ! wait_for_mysql "${SLAVE_CONTAINER}" 20; then
  echo "[*] Attempting clean re-initialization of ${SLAVE_CONTAINER} (replica volume only)..."
  docker compose -f "${PROJECT_DIR}/docker-compose.yml" -f "${PROJECT_DIR}/docker-compose.prod.yml" rm -sf mysql-slave || true
  SLAVE_VOL=$(docker volume ls -q | grep -E 'mysql_slave_data$' | head -n 1 || true)
  if [[ -n "${SLAVE_VOL}" ]]; then
    docker volume rm -f "${SLAVE_VOL}" || true
  fi
  docker compose -f "${PROJECT_DIR}/docker-compose.yml" -f "${PROJECT_DIR}/docker-compose.prod.yml" up -d mysql-slave
  wait_for_mysql "${SLAVE_CONTAINER}" 45
fi

echo "[*] Verifying Master GTID configuration..."
MASTER_GTID=$(mysql_exec "${MASTER_CONTAINER}" -Nse "SELECT @@gtid_mode;")
MASTER_ID=$(mysql_exec "${MASTER_CONTAINER}" -Nse "SELECT @@server_id;")
echo "    Master (${MASTER_CONTAINER}) server_id=${MASTER_ID}, gtid_mode=${MASTER_GTID}"

if [[ "${MASTER_GTID}" != "ON" ]]; then
  echo "[!] Master gtid_mode is not ON. Check mysql/master/my.cnf permissions (must not be world-writable) and restart Master." >&2
  exit 1
fi

echo "[*] Ensuring replication user '${REPL_USER}' exists on Master..."
mysql_exec_i "${MASTER_CONTAINER}" <<EOSQL
CREATE USER IF NOT EXISTS '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASS}';
ALTER USER '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASS}';
GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO '${REPL_USER}'@'%';
FLUSH PRIVILEGES;
EOSQL

# Check current Slave replication state (idempotent for CI/CD)
if [[ "${FORCE_RESYNC}" == "false" ]]; then
  REPL_STATUS=$(mysql_exec "${SLAVE_CONTAINER}" -e "SHOW REPLICA STATUS\G" || true)
  IO_RUNNING=$(printf '%s\n' "${REPL_STATUS}" | awk '/Replica_IO_Running:/ {print $2}')
  SQL_RUNNING=$(printf '%s\n' "${REPL_STATUS}" | awk '/Replica_SQL_Running:/ {print $2}')
  if [[ "${IO_RUNNING}" == "Yes" && "${SQL_RUNNING}" == "Yes" ]]; then
    echo "[+] Replication is already healthy (IO=Yes, SQL=Yes). Skipping re-sync (use --force to re-sync)."
    exit 0
  fi
fi

echo "[*] Preparing Slave (${SLAVE_CONTAINER}) for initial GTID snapshot..."
mysql_exec_i "${SLAVE_CONTAINER}" <<EOSQL
STOP REPLICA;
RESET REPLICA ALL;
SET GLOBAL super_read_only = OFF;
SET GLOBAL read_only = OFF;
RESET MASTER;
EOSQL

echo "[*] Streaming consistent GTID snapshot (${DATABASES}) from Master to Slave..."
docker exec -e MYSQL_PWD="${ROOT_PASS}" "${MASTER_CONTAINER}" mysqldump \
  -h 127.0.0.1 -uroot \
  --databases ${DATABASES} \
  --single-transaction \
  --routines \
  --triggers \
  --events \
  --set-gtid-purged=ON \
| mysql_exec_i "${SLAVE_CONTAINER}"

echo "[*] Configuring Replication Source on Slave and starting Replica..."
mysql_exec_i "${SLAVE_CONTAINER}" <<EOSQL
SET SESSION sql_log_bin = 0;
GRANT SELECT ON user_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON vehicle_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON cost_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON report_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON email_db.* TO '${APP_USER}'@'%';
FLUSH PRIVILEGES;
SET SESSION sql_log_bin = 1;
CHANGE REPLICATION SOURCE TO
  SOURCE_HOST='${SOURCE_HOST}',
  SOURCE_PORT=3306,
  SOURCE_USER='${REPL_USER}',
  SOURCE_PASSWORD='${REPL_PASS}',
  SOURCE_AUTO_POSITION=1,
  GET_SOURCE_PUBLIC_KEY=1;
START REPLICA;
SET GLOBAL read_only = ON;
SET GLOBAL super_read_only = ON;
EOSQL

sleep 3

echo "[*] Replication status on Slave:"
REPL_STATUS=$(mysql_exec "${SLAVE_CONTAINER}" -e "SHOW REPLICA STATUS\G")
printf '%s\n' "${REPL_STATUS}" | grep -E "Source_Host|Replica_IO_Running|Replica_SQL_Running|Seconds_Behind_Source|Executed_Gtid_Set|Last_IO_Error|Last_SQL_Error" || true

IO_RUNNING=$(printf '%s\n' "${REPL_STATUS}" | awk '/Replica_IO_Running:/ {print $2}')
SQL_RUNNING=$(printf '%s\n' "${REPL_STATUS}" | awk '/Replica_SQL_Running:/ {print $2}')

if [[ "${IO_RUNNING}" == "Yes" && "${SQL_RUNNING}" == "Yes" ]]; then
  echo "[+] SUCCESS: MySQL Master-Slave GTID Replication is UP and running!"
else
  echo "[!] WARNING: Replication did not reach IO=Yes & SQL=Yes. Check errors above." >&2
  exit 1
fi
