FROM node:24-bookworm-slim AS build

WORKDIR /app

# Prisma config and schema must be present before install because postinstall runs `prisma generate`
COPY package*.json prisma.config.ts ./
COPY prisma/ ./prisma/
RUN DATABASE_URL=file:/tmp/build.sqlite npm ci

COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# Keep prisma CLI at runtime so entrypoint.sh can run `prisma migrate deploy`
RUN npm prune --omit=dev --ignore-scripts && npm install --no-save --ignore-scripts \
    prisma@$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version")

FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package.json /app/prisma.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist
COPY entrypoint.sh ./
RUN chmod +x entrypoint.sh && mkdir -p /data

EXPOSE 4003
ENTRYPOINT ["./entrypoint.sh"]
