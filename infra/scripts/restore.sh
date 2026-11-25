#!/usr/bin/env bash
# Restauracion verificada desde copia cifrada con age hacia PostgreSQL
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Uso: $0 <archivo.sql.gz.age> <clave_privada_age>"
  exit 1
fi

ARCHIVE="$1"
IDENTITY="$2"

export PGPASSWORD="$(cat "${PGPASSWORD_FILE:-/run/secrets/db_password}")"

echo "Descifrando y restaurando $ARCHIVE..."
age -d -i "$IDENTITY" "$ARCHIVE" | gunzip -c | psql -v ON_ERROR_STOP=1
echo "Restauracion completada correctamente."
