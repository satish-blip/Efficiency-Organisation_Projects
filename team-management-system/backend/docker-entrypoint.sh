#!/bin/sh
set -e
# Apply database migrations, optionally load demo data, then start the API.
alembic upgrade head
if [ "${TMS_SEED_DEMO:-false}" = "true" ]; then
  python -m app.seed || true
fi
exec "$@"
