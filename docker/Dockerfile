# syntax=docker/dockerfile:1.7
# One image for web, worker and migrations: the monorepo ships TypeScript sources
# (workspace packages are transpiled by Next and run with tsx in the worker).
FROM node:26-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.18.0 && pnpm --version
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/learning/package.json packages/learning/
COPY packages/items/package.json packages/items/
COPY packages/ai/package.json packages/ai/
COPY packages/core/package.json packages/core/
COPY packages/ingest/package.json packages/ingest/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION GIT_SHA=$APP_VERSION
RUN pnpm --filter @aprende/web build && rm -rf apps/web/.next/cache
# Runtime only needs production deps (tsx included): drop compilers, linters and test tools.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store CI=1 pnpm install --prod --frozen-lockfile --offline

FROM base AS runtime
# deploy.sh prunes old images of the app by this label, and nothing else.
LABEL app=aprende
# pg_dump: snapshot before migrating. tini: signals.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tini \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-16 \
  && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION NODE_ENV=production UPLOADS_DIR=/data/uploads BACKUP_DIR=/data/backups EMBEDDING_CACHE_DIR=/data/models AI_SANDBOX_DIR=/tmp/aprende-ai
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /data/uploads /data/backups /data/models /tmp/aprende-ai && chown -R node:node /data /tmp/aprende-ai
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["pnpm", "--filter", "@aprende/web", "start", "--port", "3000", "--hostname", "0.0.0.0"]
