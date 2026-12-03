# Modelo de amenazas de Klaveo (STRIDE)

Documento vivo revisado antes de cada fase mayor de lanzamiento.

## 1. Activos críticos

- Contraseña maestra y claves simétricas de usuario (`userKey`) y organización (`orgKey`).
- Claves privadas RSA-OAEP 4096 bits envueltas.
- Elementos cifrados de bóveda (accesos, tarjetas, identidades, notas, adjuntos y códigos TOTP).
- Tokens de acceso, tokens de refresco rotativos y tokens SCIM 2.0.
- Integridad del registro de auditoría y de las políticas empresariales.

## 2. Fronteras de confianza

1. **Cliente (web / extensión) <-> Servidor API:** canal TLS 1.3; el servidor se trata como entorno potencialmente comprometido para confidencialidad de secretos.
2. **Content script <-> Página web arbitraria:** las páginas web son hostiles; el autorrelleno requiere acción explícita del usuario por defecto y valida visibilidad y origen.
3. **API <-> PostgreSQL:** consultas parametrizadas más seguridad a nivel de fila (RLS) como segunda barrera multi-organización.
4. **API <-> Servicios externos (SIEM, SMTP, SSO):** protección SSRF obligatoria bloqueando rangos privados y exigiendo HTTPS.

## 3. Análisis STRIDE y mitigaciones clave

| Escenario | Categoría STRIDE | Mitigación implementada en Klaveo |
|---|---|---|
| Servidor o base de datos filtrada | Divulgación de información | Cifrado cliente AES-256-GCM con Argon2id (64 MiB, 3 iter, p=4); el servidor nunca recibe secretos en claro ni la contraseña maestra. |
| Intercambio malicioso de blobs en BD | Manipulación | Datos asociados (AAD) vinculando `userId`, `orgId`, `cipherId` y propósito en cada cifrado AES-GCM. |
| Enumeración de cuentas en login | Divulgación de información | `/v1/auth/prelogin` devuelve una sal falsa determinista derivada por HMAC para correos inexistentes. |
| Robo y reutilización de token de refresco | Suplantación / Elevación | Rotación en cada refresco y detección inmediata de reutilización con revocación completa del dispositivo. |
| Fuerza bruta contra cuentas | Suplantación / DoS | Límite de tasa por IP y cuenta, bloqueo progresivo exponencial y 2FA obligatorio (TOTP/WebAuthn). |
| Sitio malicioso con formularios ocultos o iframes de terceros | Divulgación | Autorrelleno bajo acción explícita del usuario por defecto, verificación de visibilidad real, `tldts` con dominios privados PSL y bloqueo en iframes cross-origin. |
| Administrador malicioso en organización | Elevación / Repudio | Separación de roles (`owner`, `admin`, `manager`, `member`, `auditor`), registro inmutable de eventos exportable a SIEM firmado con HMAC. |
| Ataque a la cadena de suministro | Manipulación | Dependencias fijadas con `pnpm-lock.yaml`, mínimo de dependencias en `@klaveo/crypto`, SBOM y firmas Cosign en CI/CD. |
