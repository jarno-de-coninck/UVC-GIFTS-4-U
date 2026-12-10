#!/bin/sh
set -e

echo "Running PRINTZ database migrations..."
npx prisma migrate deploy

if [ "$SEED_DATABASE" = "true" ]; then
  echo "Seeding PRINTZ database..."
  npx tsx prisma/seed.ts
fi

exec node dist/server.js
