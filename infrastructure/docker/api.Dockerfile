# Company Project Hub API (NestJS + Prisma). Build from the repository root:
#   docker build -f infrastructure/docker/api.Dockerfile .
FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci -w @cph/api --include-workspace-root=false --ignore-scripts
COPY apps/api apps/api
RUN npm run build -w @cph/api

FROM base AS runtime
ENV NODE_ENV=production
# pg_dump and psql for backups and restore tests (match the postgres:17 server), tzdata for TZ.
RUN apk add --no-cache postgresql17-client tzdata
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
WORKDIR /app/apps/api
RUN mkdir -p /app/storage /app/backups /app/offsite && chown node:node /app/storage /app/backups /app/offsite
USER node
EXPOSE 4000
# Apply pending migrations, then start. migrate deploy never resets data.
CMD ["sh", "-c", "../../node_modules/.bin/prisma migrate deploy && node dist/main.js"]
