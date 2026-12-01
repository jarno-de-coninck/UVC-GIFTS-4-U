#!/bin/sh
set -e

echo "Running warehouse database migrations..."
npx prisma migrate deploy

exec node dist/server.js
