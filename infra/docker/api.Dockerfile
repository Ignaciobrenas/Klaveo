# Dockerfile multi-etapa endurecido para Klaveo API (usuario sin privilegios y compatible con solo lectura)
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json .npmrc ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web/package.json ./apps/web/package.json
COPY apps/admin/package.json ./apps/admin/package.json
COPY apps/docs/package.json ./apps/docs/package.json
COPY apps/extension/package.json ./apps/extension/package.json

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @klaveo/crypto build \
 && pnpm --filter @klaveo/shared build \
 && pnpm --filter @klaveo/api build
RUN pnpm --filter @klaveo/api --prod --legacy deploy /app/deploy \
 && cp -r /app/apps/api/dist /app/deploy/dist \
 && cp -r /app/apps/api/migrations /app/deploy/migrations

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Eliminar gestores de paquetes innecesarios en produccion para reducir superficie de ataque y CVEs
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && addgroup -S klaveo && adduser -S klaveo -G klaveo

COPY --from=builder --chown=klaveo:klaveo /app/deploy ./

USER klaveo
EXPOSE 3000
CMD ["node", "dist/server.js"]
