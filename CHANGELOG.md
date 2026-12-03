# Registro de cambios

Todos los cambios relevantes de Klaveo se documentan en este archivo siguiendo Versionado Semántico.

## [1.0.0] - 2026-12-10

### Añadido
- Paquete criptográfico `@klaveo/crypto` con Argon2id (WASM), HKDF-SHA256, AES-256-GCM con AAD, RSA-OAEP 4096, generador sin sesgo, TOTP RFC 6238, fortaleza local (`zxcvbn`) y HIBP k-anónimo.
- Sistema de diseño verde bosque `@klaveo/ui` (tema oscuro por defecto y claro, contraste WCAG AA, Radix UI, iconos Lucide y tipografías IBM Plex autoalojadas).
- API Fastify `@klaveo/api` con esquema PostgreSQL de 20 tablas, políticas RLS, `pg-boss`, autenticación anti-enumeración, rotación de refresco con detección de reutilización, 2FA, sincronización incremental, organizaciones, colecciones, políticas, SSO (OIDC/SAML 2.0), SCIM 2.0, métricas Prometheus y OpenAPI 3.1.
- Cliente SDK `@klaveo/sdk` con refresco transparente e idempotencia.
- Cliente web `@klaveo/web` con bóveda en tres columnas, atajos de teclado, paleta `Ctrl+K`, informe de salud, importación/exportación, envíos temporales Send y caché cifrada sin conexión.
- Consola de administración `@klaveo/admin` con tabla densa de miembros, colecciones, 9 políticas corporativas, registro de eventos exportable y configuración SSO/SCIM.
- Extensión Manifest V3 `@klaveo/extension` para Chromium, Edge y Firefox con WXT, `storage.session`, autorrelleno SPA/Shadow DOM, popup 360x520 y 18 ajustes configurables.
- Infraestructura de producción con Docker Compose endurecido, Caddyfile con CSP estricta, copias cifradas `age`, portal de documentación `@klaveo/docs` y pruebas E2E/carga.
