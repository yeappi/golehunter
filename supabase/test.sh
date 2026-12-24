#!/bin/sh
# 使い捨てのPostgreSQLを立てて、スキーマと権限を確認する（本番には触らない）
set -e
cd "$(dirname "$0")"
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}; D=$(mktemp -d)
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
trap 'run "$BIN/pg_ctl -D $D/db -m immediate stop >/dev/null" || true; rm -rf "$D"' EXIT
run "$BIN/initdb -D $D/db -A trust >/dev/null && $BIN/pg_ctl -D $D/db -o '-c listen_addresses= -k $D' -l $D/log -w start >/dev/null"
sql() { cat "$@" | run "psql -h $D -d postgres -q -v ON_ERROR_STOP=1 -o /dev/null" ; }
echo "create role anon; create role authenticated; create role service_role bypassrls; create schema auth; grant usage on schema auth to public;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;" | sql
sql migrations/*.sql
sql tests.sql
echo "データベースの確認: すべて成功"
