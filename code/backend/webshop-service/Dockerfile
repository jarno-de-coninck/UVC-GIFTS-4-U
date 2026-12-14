FROM node:24-bookworm-slim AS build

WORKDIR /app

# The Prisma config and schema must be there before npm ci: postinstall runs prisma generate
COPY package*.json prisma.config.ts ./
COPY prisma/ ./prisma/
# prisma.config.ts needs a DATABASE_URL, but generate doesn't connect to it, so any file works
RUN DATABASE_URL=file:/tmp/build.sqlite npm ci

COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# Only the runtime packages, plus the prisma CLI (a devDependency) for migrate deploy
RUN npm prune --omit=dev --ignore-scripts && npm install --no-save --ignore-scripts \
    prisma@$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version")

FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package.json /app/prisma.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist

EXPOSE 4002
# An empty database gets its tables and the six products first (the migrations)
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
