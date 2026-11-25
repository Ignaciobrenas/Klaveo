# Dockerfile multi-etapa endurecido para Klaveo API (usuario sin privilegios y compatible con solo lectura)
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @klaveo/crypto build \
 && pnpm --filter @klaveo/shared build \
 && pnpm --filter @klaveo/api build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S klaveo && adduser -S klaveo -G klaveo

COPY --from=builder --chown=klaveo:klaveo /app/apps/api/dist ./dist
COPY --from=builder --chown=klaveo:klaveo /app/apps/api/migrations ./migrations
COPY --from=builder --chown=klaveo:klaveo /app/apps/api/package.json ./package.json

USER klaveo
EXPOSE 3000
CMD ["node", "dist/server.js"]
