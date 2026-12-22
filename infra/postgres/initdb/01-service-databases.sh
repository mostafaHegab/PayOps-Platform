#!/bin/sh
# Database per service: each service gets its own database and login role, and can connect
# only to its own database. The admin user (POSTGRES_USER) is for humans and migrations
# tooling, never for the services.
#
# The postgres image runs this once, on first start with an empty data volume
# (/docker-entrypoint-initdb.d). After changing it: docker compose down -v && docker compose up -d
#
# Passwords come from the container environment (see compose.yaml), never from this file.
# No `set -u`: the entrypoint sources .sh files that aren't executable, so shell options
# would leak into it. ON_ERROR_STOP makes psql fail the init instead.

create_service_database() {
  # $1 = database and role name, $2 = role password
  # Variables are passed with -v and quoted by psql (:"ident" / :'literal'), so names and
  # passwords can't break out of the SQL.
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v name="$1" -v password="$2" <<'SQL'
CREATE ROLE :"name" LOGIN PASSWORD :'password';
CREATE DATABASE :"name" OWNER :"name";
-- By default every role may connect to every database (PUBLIC has CONNECT). Revoke it so
-- one service can't read another's data; the owner keeps its own rights.
REVOKE ALL ON DATABASE :"name" FROM PUBLIC;
SQL
}

create_service_database webhook_api "$WEBHOOK_API_DB_PASSWORD"
create_service_database ledger_worker "$LEDGER_WORKER_DB_PASSWORD"
create_service_database ai_copilot "$AI_COPILOT_DB_PASSWORD"
