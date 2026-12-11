#!/bin/sh
set -e

echo "Running DHL database migrations..."
npx prisma migrate deploy

exec node dist/server.js
