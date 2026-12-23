#!/bin/sh
# Runs the SaaS tenant-isolation tests on a throwaway local Postgres (no Docker, no Supabase needed).
# Needs Postgres server binaries (initdb/pg_ctl) and psql. Usage: pnpm run test:db
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
SCHEMA=${SCHEMA:-$ROOT/supabase/saas/schema.sql}
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$BIN/initdb" ] || { echo "initdb tidak ditemukan. Set PG_BIN ke folder bin Postgres." >&2; exit 1; }

DIR=$(mktemp -d)
PORT=${PG_TEST_PORT:-54329}
cleanup() { "$BIN/pg_ctl" -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

"$BIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null

run() { psql -X -q -v ON_ERROR_STOP=1 -h "$DIR" -p "$PORT" -U postgres -d postgres "$@"; }
quiet() { PGOPTIONS='-c client_min_messages=warning' run "$@"; }
quiet -f "$ROOT/supabase/saas/test/shim.sql"
# OLD_SCHEMA=<older schema.sql>: start from that version, to test the upgrade path a live project takes.
[ -n "${OLD_SCHEMA:-}" ] && quiet -f "$OLD_SCHEMA"
quiet -f "$SCHEMA"
quiet -f "$SCHEMA" # must be safe to re-run
# No pipe into a filter here: its exit code would hide psql's failure.
if run -f "$ROOT/supabase/saas/test/isolation.sql" >"$DIR/out" 2>&1; then status=0; else status=1; fi
sed -n 's/^psql:[^ ]* NOTICE:  //p; s/^psql:[^ ]* ERROR:  /GAGAL: /p; /PASSED/p' "$DIR/out"
exit $status
