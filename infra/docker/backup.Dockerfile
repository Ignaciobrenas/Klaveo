# Contenedor ligero para volcados diarios de PostgreSQL cifrados con age
FROM postgres:16-alpine

RUN apk add --no-cache age bash tzdata
COPY infra/scripts/backup.sh /usr/local/bin/backup.sh
COPY infra/scripts/restore.sh /usr/local/bin/restore.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh

# Ejecucion diaria programada a las 02:30 UTC
CMD ["sh", "-c", "while true; do /usr/local/bin/backup.sh; sleep 86400; done"]
