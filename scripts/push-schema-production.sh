#!/bin/bash
# `drizzle-kit push` changed production without leaving a record, which is how the old
# migration files stopped matching the real database. Use versioned migrations instead.
echo "db:push:prod has been replaced by versioned migrations."
echo ""
echo "  1. Back up the production database and check that the backup restores."
echo "  2. First time only:  DATABASE_URL=... npm run db:migrate -- --adopt"
echo "  3. After that:       DATABASE_URL=... npm run db:migrate"
echo ""
echo "See docs/DEPLOYMENT.md."
exit 1
