#!/bin/sh
set -e

echo "Syncing database schema..."
npx prisma db push --skip-generate

echo "Seeding demo account and sample data..."
npx tsx prisma/seed.ts

echo "Starting Next.js + BullMQ worker server..."
exec node server.js
