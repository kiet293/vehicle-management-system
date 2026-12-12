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
DATABASES="user_db vehicle_db cost_db report_db"

wait_for_mysql() {
  local container="$1"
  echo "[*] Waiting for ${container} to be ready..."
  for i in $(seq 1 30); do
    if docker exec "${container}" mysqladmin ping -h localhost -uroot -p"${ROOT_PASS}" --silent >/dev/null 2>&1; then
      echo "[+] ${container} is ready."
      return 0
    fi
    sleep 2
  done
  echo "[!] Timed out waiting for ${container}." >&2
  exit 1
}

wait_for_mysql "${MASTER_CONTAINER}"
wait_for_mysql "${SLAVE_CONTAINER}"

echo "[*] Verifying Master GTID configuration..."
MASTER_GTID=$(docker exec "${MASTER_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -Nse "SELECT @@gtid_mode;" 2>/dev/null)
MASTER_ID=$(docker exec "${MASTER_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -Nse "SELECT @@server_id;" 2>/dev/null)
echo "    Master (${MASTER_CONTAINER}) server_id=${MASTER_ID}, gtid_mode=${MASTER_GTID}"

if [[ "${MASTER_GTID}" != "ON" ]]; then
  echo "[!] Master gtid_mode is not ON. Check mysql/master/my.cnf permissions (must not be world-writable) and restart Master." >&2
  exit 1
fi

echo "[*] Ensuring replication user '${REPL_USER}' exists on Master..."
docker exec -i "${MASTER_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" 2>/dev/null <<EOSQL
CREATE USER IF NOT EXISTS '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASS}';
ALTER USER '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASS}';
GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO '${REPL_USER}'@'%';
FLUSH PRIVILEGES;
EOSQL

# Check current Slave replication state (idempotent for CI/CD)
if [[ "${FORCE_RESYNC}" == "false" ]]; then
  IO_RUNNING=$(docker exec "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -e "SHOW REPLICA STATUS\G" 2>/dev/null | awk '/Replica_IO_Running:/ {print $2}')
  SQL_RUNNING=$(docker exec "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -e "SHOW REPLICA STATUS\G" 2>/dev/null | awk '/Replica_SQL_Running:/ {print $2}')
  if [[ "${IO_RUNNING}" == "Yes" && "${SQL_RUNNING}" == "Yes" ]]; then
    echo "[+] Replication is already healthy (IO=Yes, SQL=Yes). Skipping re-sync (use --force to re-sync)."
    exit 0
  fi
fi

echo "[*] Preparing Slave (${SLAVE_CONTAINER}) for initial GTID snapshot..."
docker exec -i "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" 2>/dev/null <<EOSQL
STOP REPLICA;
RESET REPLICA ALL;
SET GLOBAL super_read_only = OFF;
SET GLOBAL read_only = OFF;
RESET MASTER;
EOSQL

echo "[*] Streaming consistent GTID snapshot (${DATABASES}) from Master to Slave..."
docker exec "${MASTER_CONTAINER}" mysqldump \
  -uroot -p"${ROOT_PASS}" \
  --databases ${DATABASES} \
  --single-transaction \
  --routines \
  --triggers \
  --events \
  --set-gtid-purged=ON \
  2>/dev/null \
| docker exec -i "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" 2>/dev/null

echo "[*] Configuring Replication Source on Slave and starting Replica..."
docker exec -i "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" 2>/dev/null <<EOSQL
SET SESSION sql_log_bin = 0;
GRANT SELECT ON user_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON vehicle_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON cost_db.* TO '${APP_USER}'@'%';
GRANT SELECT ON report_db.* TO '${APP_USER}'@'%';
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
docker exec "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -e "SHOW REPLICA STATUS\G" 2>/dev/null \
  | grep -E "Source_Host|Replica_IO_Running|Replica_SQL_Running|Seconds_Behind_Source|Executed_Gtid_Set|Last_IO_Error|Last_SQL_Error"

IO_RUNNING=$(docker exec "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -e "SHOW REPLICA STATUS\G" 2>/dev/null | awk '/Replica_IO_Running:/ {print $2}')
SQL_RUNNING=$(docker exec "${SLAVE_CONTAINER}" mysql -uroot -p"${ROOT_PASS}" -e "SHOW REPLICA STATUS\G" 2>/dev/null | awk '/Replica_SQL_Running:/ {print $2}')

if [[ "${IO_RUNNING}" == "Yes" && "${SQL_RUNNING}" == "Yes" ]]; then
  echo "[+] SUCCESS: MySQL Master-Slave GTID Replication is UP and running!"
else
  echo "[!] WARNING: Replication did not reach IO=Yes & SQL=Yes. Check errors above." >&2
  exit 1
fi
