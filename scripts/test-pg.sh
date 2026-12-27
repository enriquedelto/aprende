#!/usr/bin/env bash
# Run the whole suite against a real Postgres through the production driver (postgres-js).
# PGlite (the default in tests) accepts things postgres-js rejects, so run this before deploying.
#   pnpm test:pg              → disposable pgvector container on the NUC, reached through an SSH tunnel
#   TEST_DATABASE_URL=… pnpm test:pg   → use that server instead (needs pgvector and CREATE DATABASE)
#   pnpm e2e:pg (this script with "e2e") → the Playwright suite, web app included, on that database
#                                          (build first: pnpm --filter @aprende/web build)
set -euo pipefail
MODE="${1:-unit}"
if [ -n "${TEST_DATABASE_URL:-}" ] && [ "$MODE" = unit ]; then exec npx vitest run; fi
HOST="${TEST_PG_HOST:-nuc}"
PORT=55432
ssh "$HOST" "docker rm -fv aprende-testpg >/dev/null 2>&1; docker run -d --rm --name aprende-testpg -e POSTGRES_PASSWORD=pruebas -p 127.0.0.1:$PORT:5432 pgvector/pgvector:pg16 >/dev/null
  for i in \$(seq 1 30); do docker exec aprende-testpg pg_isready -U postgres >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1"
ssh -N -o ExitOnForwardFailure=yes -L "$PORT:127.0.0.1:$PORT" "$HOST" &
TUNNEL=$!
cleanup() { kill "$TUNNEL" 2>/dev/null || true; ssh "$HOST" "docker rm -fv aprende-testpg >/dev/null 2>&1" || true; }
trap cleanup EXIT
sleep 2
URL="postgres://postgres:pruebas@127.0.0.1:$PORT/postgres"
if [ "$MODE" = e2e ]; then
  E2E_DATABASE_URL="$URL" pnpm --filter @aprende/web e2e
else
  TEST_DATABASE_URL="$URL" npx vitest run
fi
