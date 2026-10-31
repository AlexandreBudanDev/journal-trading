# syntax=docker/dockerfile:1
# Image du front : build statique Nuxt servi par Caddy, qui route aussi /api vers l'API.

# 1. Build statique
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @tj/web... --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @tj/shared build \
 && pnpm --filter @tj/web build \
 && node apps/web/scripts/csp.mjs apps/web/.output/public /csp.caddy

# 2. Service : Caddy + fichiers statiques + CSP calculée au build
FROM caddy:2-alpine
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /csp.caddy /etc/caddy/csp.caddy
COPY --from=build /repo/apps/web/.output/public /srv
