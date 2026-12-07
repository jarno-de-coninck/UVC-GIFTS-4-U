#!/bin/sh
set -e

echo "Running HK database migrations..."
npx prisma migrate deploy

exec node dist/server.js
