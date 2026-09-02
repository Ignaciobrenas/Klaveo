# Klaveo

Gestor de contraseñas zero-knowledge y auto-alojable diseñado para equipos y empresas.

Klaveo permite guardar, compartir y auditar credenciales corporativas sin que el servidor pueda descifrar nunca ningún secreto. Toda la criptografía crítica se ejecuta exclusivamente en el cliente mediante WebCrypto y Argon2id (WASM).

## Principios fundamentales

- **Zero-knowledge estricto:** el servidor nunca recibe la contraseña maestra ni secretos en claro.
- **Productividad por teclado:** paleta de comandos (`Ctrl+K`), atajos rápidos y copia con borrado automático del portapapeles.
- **Control empresarial:** organizaciones, colecciones, grupos, políticas de seguridad, SSO (OIDC y SAML 2.0), SCIM 2.0 y auditoría exportable.
- **Despliegue sencillo:** instalación con un solo comando mediante Docker Compose, PostgreSQL 16 y Caddy con HTTPS automático.

## Estructura del monorepo

```text
/
├─ apps/
│  ├─ api/        # Backend Fastify + Zod + PostgreSQL + pg-boss
│  ├─ web/        # Cliente web React + Vite + TanStack Query + Tailwind
│  ├─ admin/      # Consola de administración para equipos y empresas
│  ├─ extension/  # Extensión Manifest V3 (Chromium, Edge y Firefox) con WXT
│  └─ docs/       # Portal de documentación técnica y guías de operación
├─ packages/
│  ├─ crypto/     # Criptografía cliente (Argon2id, HKDF, AES-256-GCM, RSA-OAEP, TOTP)
│  ├─ shared/     # Esquemas Zod, i18n (es, ca, en), coincidencia URI e importadores
│  ├─ ui/         # Sistema de diseño verde bosque sobre Radix UI y Lucide
│  ├─ sdk/        # Cliente tipado de API con refresco automático e idempotencia
│  └─ config/     # Configuraciones compartidas de TypeScript y Tailwind
└─ infra/
   ├─ docker/     # Dockerfiles multi-etapa endurecidos (API y copias con age)
   ├─ caddy/      # Configuración Caddyfile con CSP estricta y HSTS
   └─ scripts/    # Instalación de un comando, copias cifradas y restauración
```

## Inicio rápido en desarrollo

Requisitos: Node.js 22+, pnpm 10+ y Docker (opcional para PostgreSQL y Mailpit).

```bash
# Instalar dependencias del monorepo
pnpm install

# Levantar PostgreSQL 16 y Mailpit en segundo plano
docker compose -f docker-compose.dev.yml up -d

# Aplicar migraciones versionadas
pnpm db:migrate

# Ejecutar API, cliente web, consola de administración y documentación
pnpm dev
```

## Comandos principales

- `pnpm build` — Compila todos los paquetes y aplicaciones.
- `pnpm test` — Ejecuta la batería completa de pruebas unitarias, vectores criptográficos, propiedades e integración.
- `pnpm typecheck` — Comprueba tipos en modo estricto en todo el monorepo.
- `pnpm lint` — Analiza el código con ESLint.
- `pnpm ext:zip:chrome` / `pnpm ext:zip:firefox` — Genera los paquetes distribuibles de la extensión.

## Seguridad y licencia

Consulta [SECURITY.md](./SECURITY.md) para notificar vulnerabilidades de forma responsable y [CONTRIBUTING.md](./CONTRIBUTING.md) para contribuir al proyecto.

Distribuido bajo licencia **AGPL-3.0-only**.
