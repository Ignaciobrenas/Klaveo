# Runbooks de operación de Klaveo

## 1. Despliegue inicial en VPS limpio (UE)

1. Configurar cortafuegos permitiendo solo puertos `80`, `443` y SSH restringido por clave.
2. Configurar DNS (`A`/`AAAA`) apuntando al VPS y registros `SPF`, `DKIM` y `DMARC` para correo transaccional.
3. Ejecutar `bash infra/scripts/install.sh vault.tudominio.es`.
4. Extraer `secrets/backup_identity.key` a un soporte seguro fuera del servidor.
5. Verificar salud en `https://vault.tudominio.es/api/v1/health`.

## 2. Actualización y rollback

```bash
# Actualización estándar con migraciones automáticas
docker compose pull
docker compose up -d

# Rollback a versión anterior fijada por etiqueta semver
API_IMAGE=ghcr.io/klaveo/klaveo-api:v1.0.0 docker compose up -d api
```

## 3. Prueba mensual de restauración (RPO 24 h / RTO 4 h)

1. Seleccionar la última copia diaria cifrada `.sql.gz.age` en almacenamiento externo.
2. Levantar un contenedor PostgreSQL aislado de verificación.
3. Ejecutar `./infra/scripts/restore.sh <archivo.sql.gz.age> <backup_identity.key>`.
4. Verificar conteo de tablas, migraciones aplicadas e integridad referencial.
5. Documentar fecha, duración y resultado de la prueba.

## 4. Rotación de secretos del servidor

- **JWT_SECRET:** actualizar `./secrets/jwt_secret` y reiniciar `api` (invalida tokens de acceso de 15 min; los clientes renuevan o reautentican).
- **DB_PASSWORD:** rotar contraseña en PostgreSQL, actualizar `secrets/db_password` y `secrets/database_url`, reiniciar `api` y `backup`.

## 5. Respuesta a incidentes y notificación RGPD (72 h)

1. **Contención:** revocar sesiones comprometidas, rotar secretos y aislar contenedor afectado.
2. **Evaluación:** determinar si hay fuga de datos personales (correos, IPs, metadatos); confirmar que las bóvedas permanecen cifradas zero-knowledge.
3. **Notificación:** en caso de brecha que afecte a derechos y libertades, notificar a la autoridad de control (AEPD u homóloga UE) antes de 72 horas y comunicar medidas a los clientes afectados.
