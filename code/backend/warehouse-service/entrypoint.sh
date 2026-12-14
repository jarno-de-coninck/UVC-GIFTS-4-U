#!/bin/sh
set -e

echo "Running warehouse database migrations..."
npx prisma migrate deploy

if [ "$SEED_DATABASE" = "true" ]; then
  echo "Seeding warehouse database..."
  npx tsx prisma/seed.ts
fi

exec node dist/server.js
