#!/bin/bash
set -e

REPL_USER="${MYSQL_REPL_USER:-repl_user}"
REPL_PASSWORD="${MYSQL_REPL_PASSWORD:-repl_password}"

echo "[init-replication] Creating replication user '${REPL_USER}'..."
mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<-EOSQL
  CREATE USER IF NOT EXISTS '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASSWORD}';
  GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO '${REPL_USER}'@'%';
  FLUSH PRIVILEGES;
EOSQL
echo "[init-replication] Replication user ready."
