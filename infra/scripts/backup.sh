#!/usr/bin/env bash
# Volcado diario de PostgreSQL cifrado con age y politica de retencion 7d / 4w / 12m
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"

export PGPASSWORD="$(cat "${PGPASSWORD_FILE:-/run/secrets/db_password}")"
RECIPIENT="$(cat "${AGE_RECIPIENT_FILE:-/run/secrets/backup_recipient}")"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DAY_OF_WEEK="$(date -u +%u)"
DAY_OF_MONTH="$(date -u +%d)"
TARGET="$BACKUP_DIR/daily/klaveo-${STAMP}.sql.gz.age"

# Volcado comprimido y cifrado en vuelo antes de escribir a disco
pg_dump --format=plain --no-owner --no-acl | gzip -9 | age -r "$RECIPIENT" -o "$TARGET"

if [ "$DAY_OF_WEEK" = "7" ]; then
  cp "$TARGET" "$BACKUP_DIR/weekly/klaveo-weekly-${STAMP}.sql.gz.age"
fi

if [ "$DAY_OF_MONTH" = "01" ]; then
  cp "$TARGET" "$BACKUP_DIR/monthly/klaveo-monthly-${STAMP}.sql.gz.age"
fi

# Retencion: 7 diarias, 4 semanales, 12 mensuales
find "$BACKUP_DIR/daily" -type f -name '*.age' | sort -r | tail -n +8 | xargs -r rm -f
find "$BACKUP_DIR/weekly" -type f -name '*.age' | sort -r | tail -n +5 | xargs -r rm -f
find "$BACKUP_DIR/monthly" -type f -name '*.age' | sort -r | tail -n +13 | xargs -r rm -f

echo "Copia cifrada completada: $TARGET"
