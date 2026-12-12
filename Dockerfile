# syntax=docker/dockerfile:1
#
# One Dockerfile for the whole monorepo, with a final target per app:
#   docker build --target api .
#   docker build --target storefront .
#   docker build --target admin .
# Each app is pruned with `turbo prune --docker`, so an image only contains
# that app plus the workspace packages it depends on.

ARG NODE_VERSION=24

# ---------- base ----------
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat && corepack enable
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV TURBO_TELEMETRY_DISABLED=1
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ---------- prune: one subset per app ----------
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.14 prune api --docker --out-dir /out/api \
 && pnpm dlx turbo@2.11.14 prune storefront --docker --out-dir /out/storefront \
 && pnpm dlx turbo@2.11.14 prune admin --docker --out-dir /out/admin

# ======================================================================
# API (NestJS)
# ======================================================================
FROM base AS api-builder
COPY --from=pruner /out/api/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /out/api/full/ .
RUN pnpm turbo run build --filter=api \
 && pnpm --filter=api deploy --prod --legacy /prod/api

FROM node:${NODE_VERSION}-alpine AS api
ENV NODE_ENV=production
ENV PORT=4000
WORKDIR /app
COPY --from=api-builder --chown=node:node /prod/api .
# Uploaded files: the media volume is mounted here. A new volume copies this
# folder's owner, so the API (user node) can write to it.
RUN mkdir -p /data/media && chown node:node /data/media
USER node
EXPOSE 4000
# Bring the database schema up to date, then start the API. A failed
# migration stops the container instead of running against an old schema.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/main.js"]

# ======================================================================
# Storefront (Next.js, standalone output)
# ======================================================================
FROM base AS storefront-builder
# Public, build-time values (inlined into the client bundle). Never secrets.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY --from=pruner /out/storefront/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /out/storefront/full/ .
RUN pnpm turbo run build --filter=storefront

FROM node:${NODE_VERSION}-alpine AS storefront
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=storefront-builder --chown=node:node /app/apps/storefront/.next/standalone ./
COPY --from=storefront-builder --chown=node:node /app/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=storefront-builder --chown=node:node /app/apps/storefront/public ./apps/storefront/public
USER node
EXPOSE 3000
CMD ["node", "apps/storefront/server.js"]

# ======================================================================
# Admin (Vite SPA, served as static files by unprivileged nginx)
# ======================================================================
FROM base AS admin-builder
# Public, build-time values (inlined into the bundle). Never secrets.
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
COPY --from=pruner /out/admin/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /out/admin/full/ .
RUN pnpm turbo run build --filter=admin

FROM nginxinc/nginx-unprivileged:1.29-alpine AS admin
COPY deploy/nginx/admin.conf /etc/nginx/conf.d/default.conf
COPY --from=admin-builder /app/apps/admin/dist /usr/share/nginx/html
EXPOSE 8080
