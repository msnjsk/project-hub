#!/usr/bin/env bash
# Post-deployment check for Company Project Hub. Run on the server from the
# repository folder after `docker compose up -d --build`:
#
#   bash infrastructure/scripts/smoke-test.sh            # uses APP_ORIGIN from .env
#   bash infrastructure/scripts/smoke-test.sh http://10.0.0.5
#
# It only reads: no data is created or changed, and no secret value is printed.
set -uo pipefail

cd "$(dirname "$0")/../.." || exit 1
pass=0
fail=0
warn=0
ok()   { echo "  PASS  $1"; pass=$((pass + 1)); }
bad()  { echo "  FAIL  $1"; fail=$((fail + 1)); }
note() { echo "  WARN  $1"; warn=$((warn + 1)); }

# Reads one setting from .env without printing it anywhere.
env_value() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
has_value() { [ -n "$(env_value "$1")" ]; }

BASE="${1:-$(env_value APP_ORIGIN)}"
BASE="${BASE:-http://localhost}"
BASE="${BASE%/}"
CURL=(curl -sS --max-time 15)
# Internal CA or a host name that does not resolve from the server itself: allow -k with INSECURE=1.
[ "${INSECURE:-0}" = "1" ] && CURL+=(-k)

echo "Company Project Hub smoke test against $BASE"

echo "[configuration]"
if [ -f .env ]; then
  ok ".env exists"
  perms=$(stat -c %a .env)
  [ "$perms" = "600" ] && ok ".env is private (600)" || bad ".env permissions are $perms; run: chmod 600 .env"
else
  bad ".env is missing (cp .env.example .env)"
fi
pw=$(env_value POSTGRES_PASSWORD)
if [ ${#pw} -ge 20 ]; then ok "POSTGRES_PASSWORD is set and long"; else bad "POSTGRES_PASSWORD is missing or shorter than 20 characters"; fi
unset pw
has_value BACKUP_ENCRYPTION_KEY && ok "BACKUP_ENCRYPTION_KEY is set" || bad "BACKUP_ENCRYPTION_KEY is empty: backups cannot run"
has_value APP_ORIGIN && ok "APP_ORIGIN is set" || bad "APP_ORIGIN is empty: sign-in and MCP origin checks will fail"
case "$(env_value APP_ORIGIN)" in
  https://*) [ "$(env_value COOKIE_SECURE)" = "true" ] && ok "HTTPS origin with COOKIE_SECURE=true" || bad "APP_ORIGIN is https but COOKIE_SECURE is not true" ;;
  *) note "APP_ORIGIN is plain HTTP: use HTTPS (or a VPN) for anything beyond a trusted LAN" ;;
esac
has_value TZ && ok "TZ is set ($(env_value TZ))" || note "TZ is not set: the daily backup runs on UTC"

echo "[containers]"
for service in postgres api web nginx; do
  state=$(docker compose ps --format '{{.Service}} {{.State}} {{.Health}}' 2>/dev/null | awk -v s="$service" '$1 == s { print $2, $3 }')
  case "$state" in
    "running healthy" | "running ") ok "$service is running${state#running}" ;;
    "") bad "$service is not running" ;;
    *) bad "$service: $state" ;;
  esac
done
if docker compose exec -T api sh -c 'pg_dump --version && psql --version' >/dev/null 2>&1; then ok "pg_dump and psql available in the api container"; else bad "pg_dump/psql missing in the api container"; fi
if docker compose exec -T api ../../node_modules/.bin/prisma migrate status >/dev/null 2>&1; then ok "database migrations are up to date"; else bad "prisma migrate status reports pending or failed migrations (docker compose logs api)"; fi

echo "[network exposure]"
if command -v ss >/dev/null; then
  if ss -ltn | awk '{ print $4 }' | grep -qE '[:.]5432$'; then bad "PostgreSQL port 5432 is listening on the host: do not publish it in production"; else ok "PostgreSQL is not published on the host"; fi
  for port in 3000 4000; do
    ss -ltn | awk '{ print $4 }' | grep -qE "[:.]$port\$" && note "port $port is listening on the host: only nginx should be published" || ok "port $port is not published"
  done
fi
if command -v ufw >/dev/null && sudo -n true 2>/dev/null; then
  sudo ufw status | grep -q "Status: active" && ok "ufw firewall is active" || note "ufw is inactive"
fi

echo "[http]"
health=$("${CURL[@]}" "$BASE/api/health" 2>/dev/null)
echo "$health" | grep -q '"status":"ok"' && ok "GET /api/health is ok" || bad "GET /api/health failed: $health"
echo "$health" | grep -q '"database":"up"' && ok "database reachable from the API" || bad "API cannot reach the database"
code=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$BASE/login")
[ "$code" = "200" ] && ok "sign-in page loads (200)" || bad "sign-in page returned $code"
code=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$BASE/api/projects")
[ "$code" = "401" ] && ok "API refuses requests without a session (401)" || bad "GET /api/projects without a session returned $code (expected 401)"
code=$("${CURL[@]}" -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "$BASE/api/mcp")
[ "$code" = "401" ] && ok "MCP endpoint refuses requests without a token (401)" || bad "POST /api/mcp without a token returned $code (expected 401)"
code=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$BASE/api/docs")
[ "$code" = "404" ] && ok "API docs are off in production" || note "/api/docs returned $code (expected 404 in production)"
headers=$("${CURL[@]}" -I "$BASE/login" 2>/dev/null | tr -d '\r')
for header in "X-Content-Type-Options: nosniff" "X-Frame-Options: DENY" "Referrer-Policy"; do
  echo "$headers" | grep -qi "^$header" && ok "header $header" || bad "missing header $header"
done
echo "$headers" | grep -qi '^server: nginx/' && bad "nginx version is exposed" || ok "server version hidden"
echo "$headers" | grep -qi '^x-powered-by' && bad "X-Powered-By header is exposed" || ok "no X-Powered-By header"
case "$BASE" in
  https://*)
    echo "$headers" | grep -qi '^strict-transport-security' && ok "HSTS header present" || bad "HSTS header missing on HTTPS"
    redirect=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "http://${BASE#https://}/login")
    [ "$redirect" = "301" ] && ok "plain HTTP redirects to HTTPS" || note "plain HTTP returned $redirect (expected 301)"
    ;;
esac

echo "[backups]"
docker compose exec -T api sh -c 'test -w /app/backups' 2>/dev/null && ok "backup folder is writable" || bad "/app/backups is not writable by the api container"
if has_value BACKUP_OFFSITE_DIR; then
  docker compose exec -T api sh -c "test -w \"$(env_value BACKUP_OFFSITE_DIR)\"" 2>/dev/null && ok "offsite backup folder is writable" || bad "offsite folder is not writable: sudo chown 1000:1000 on the host folder"
else
  note "no offsite backup copy configured (BACKUP_OFFSITE_DIR)"
fi
count=$(docker compose exec -T api sh -c 'ls /app/backups/*.cphbak 2>/dev/null | wc -l' 2>/dev/null | tr -d '[:space:]')
[ "${count:-0}" -gt 0 ] && ok "$count backup archive(s) present" || note "no backups yet: Backups > Back up now, then wait for Verified"

echo
echo "Result: $pass passed, $fail failed, $warn warnings"
[ "$fail" -eq 0 ]
