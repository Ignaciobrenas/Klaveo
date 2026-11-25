#!/usr/bin/env bash
# Instalador de un comando para Klaveo: genera secretos, par de claves age y levanta Docker Compose
set -euo pipefail

DOMAIN="${1:-vault.klaveo.local}"
SECRETS_DIR="./secrets"

mkdir -p "$SECRETS_DIR"
chmod 700 "$SECRETS_DIR"

generate_secret() {
  local target="$1"
  local bytes="${2:-32}"
  if [ ! -f "$target" ]; then
    openssl rand -base64 "$bytes" | tr -d '\n/+=' | head -c "$bytes" > "$target"
    chmod 600 "$target"
  fi
}

generate_secret "$SECRETS_DIR/db_password" 32
generate_secret "$SECRETS_DIR/jwt_secret" 48
generate_secret "$SECRETS_DIR/salt_pepper" 32

DB_PASS="$(cat "$SECRETS_DIR/db_password")"
if [ ! -f "$SECRETS_DIR/database_url" ]; then
  printf "postgres://vault:%s@db:5432/vault" "$DB_PASS" > "$SECRETS_DIR/database_url"
  chmod 600 "$SECRETS_DIR/database_url"
fi

if [ ! -f "$SECRETS_DIR/smtp_url" ]; then
  printf "smtp://mailpit:1025" > "$SECRETS_DIR/smtp_url"
  chmod 600 "$SECRETS_DIR/smtp_url"
fi

if [ ! -f "$SECRETS_DIR/backup_recipient" ]; then
  if command -v age-keygen >/dev/null 2>&1; then
    age-keygen -o "$SECRETS_DIR/backup_identity.key" >/dev/null 2>&1
    grep "^# public key:" "$SECRETS_DIR/backup_identity.key" | awk '{print $4}' > "$SECRETS_DIR/backup_recipient"
    chmod 600 "$SECRETS_DIR/backup_identity.key" "$SECRETS_DIR/backup_recipient"
    echo "Clave privada de recuperacion guardada en $SECRETS_DIR/backup_identity.key (guardala fuera del servidor)."
  else
    printf "age1reemplazarconclavepublicareal" > "$SECRETS_DIR/backup_recipient"
  fi
fi

echo "DOMAIN=$DOMAIN" > .env
echo "Secretos inicializados correctamente para $DOMAIN."
echo "Levantando servicios con Docker Compose..."
docker compose up -d
echo "Klaveo desplegado en https://$DOMAIN"
