#!/bin/sh
set -e

echo "Running PRINTZ database migrations..."
npx prisma migrate deploy

exec node dist/server.js
