# syntax=docker/dockerfile:1
# Image de l'API. Contexte de build : racine du monorepo (docker compose s'en charge).

# 1. Base commune : Node + pnpm (version figée par packageManager)
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

# 2. Build : dépendances du seul périmètre API, compilation, puis extraction autonome
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @tj/api...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @tj/shared build && pnpm --filter @tj/api build \
 && pnpm --filter @tj/api deploy --legacy --prod /out

# 3. Exécution : image minimale, utilisateur non root
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${API_PORT:-3001}/api/health" || exit 1
# Migrations appliquées au démarrage : sûr ici car une seule instance de l'API tourne.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/server.js"]
