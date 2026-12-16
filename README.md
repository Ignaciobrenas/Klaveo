<div align="center">
  <a href="https://github.com/Ignaciobrenas/Klaveo">
    <img src="./docs/assets/klaveo-banner.svg" alt="Klaveo — Gestor de contraseñas zero-knowledge y autenticador 2FA" width="100%" />
  </a>

  <br />
  <br />

  <p>
    <strong>Gestor de contraseñas zero-knowledge, autenticador 2FA interno y plataforma de secretos auto-alojable para personas, equipos y empresas.</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Zero--Knowledge-Argon2id%20%2B%20AES--256--GCM-143B2A?style=for-the-badge&logo=letsencrypt&logoColor=E9BA17" alt="Zero-Knowledge Argon2id y AES-256-GCM" />
    <img src="https://img.shields.io/badge/TypeScript-Strict-143B2A?style=for-the-badge&logo=typescript&logoColor=2E8B63" alt="TypeScript Strict" />
    <img src="https://img.shields.io/badge/React_19-Tailwind_CSS-143B2A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19 y Tailwind CSS" />
    <img src="https://img.shields.io/badge/Fastify_5-PostgreSQL_16-143B2A?style=for-the-badge&logo=postgresql&logoColor=FFFFFF" alt="Fastify 5 y PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Manifest_V3-Opera_GX_%7C_Chrome_%7C_Firefox-143B2A?style=for-the-badge&logo=opera&logoColor=FF1B2D" alt="Extensión Manifest V3" />
    <img src="https://img.shields.io/badge/Licencia-AGPL--3.0--only-143B2A?style=for-the-badge&logo=gnu&logoColor=E9BA17" alt="Licencia AGPL-3.0-only" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/i18n-ES_%7C_EN_%7C_CA-1F5C43?style=flat-square&logo=googletranslate&logoColor=FFFFFF" alt="Internacionalización ES EN CA" />
    <img src="https://img.shields.io/badge/Tema-Oscuro_%26_Claro-1F5C43?style=flat-square&logo=chromatic&logoColor=FFFFFF" alt="Modo oscuro y claro" />
    <img src="https://img.shields.io/badge/Autenticador_2FA-TOTP_RFC_6238_%2B_QR-1F5C43?style=flat-square&logo=authy&logoColor=FFFFFF" alt="Autenticador 2FA RFC 6238" />
    <img src="https://img.shields.io/badge/Despliegue-Docker_%2B_Caddy_HTTPS-1F5C43?style=flat-square&logo=docker&logoColor=FFFFFF" alt="Docker y Caddy" />
    <img src="https://img.shields.io/badge/Iconografía-Lucide_%2B_Simple_Icons-1F5C43?style=flat-square&logo=lucide&logoColor=FFFFFF" alt="Lucide y Simple Icons" />
    <img src="https://img.shields.io/badge/Monorepo-pnpm_%2B_Turborepo-1F5C43?style=flat-square&logo=turborepo&logoColor=FFFFFF" alt="pnpm y Turborepo" />
  </p>

  <p>
    <a href="#capturas-reales">Capturas reales</a>
    &nbsp;&middot;&nbsp;
    <a href="#capacidades-principales">Capacidades</a>
    &nbsp;&middot;&nbsp;
    <a href="#arquitectura-zero-knowledge">Arquitectura</a>
    &nbsp;&middot;&nbsp;
    <a href="#klaveo-vs-bitwarden">Comparativa</a>
    &nbsp;&middot;&nbsp;
    <a href="#extensión-de-navegador-mv3">Extensión MV3</a>
    &nbsp;&middot;&nbsp;
    <a href="#inicio-rápido-en-desarrollo">Inicio rápido</a>
    &nbsp;&middot;&nbsp;
    <a href="#despliegue-auto-alojado">Despliegue</a>
  </p>
</div>

---

## Qué es Klaveo

**Klaveo** es una suite completa de gestión de credenciales y autenticación en dos pasos donde **toda la criptografía se ejecuta exclusivamente en el cliente** mediante WebCrypto y Argon2id (WebAssembly). El servidor nunca recibe la contraseña maestra ni almacena secretos en claro: únicamente custodia bloques cifrados autenticados y metadatos mínimos para sincronización, auditoría y control de acceso empresarial.

Diseñado con una estética verde bosque de alto contraste, bordes redondeados consistentes, **modo oscuro y modo claro**, **internacionalización completa (`es`, `en`, `ca`)**, microinteracciones físicas con Framer Motion y fondos WebGL2 reactivos en las pantallas de acceso y desbloqueo.

---

## Capturas reales

Todas las capturas han sido tomadas directamente sobre las aplicaciones en ejecución (`@klaveo/web`, `@klaveo/admin` y `@klaveo/docs`) contra la API local, sin datos simulados.

### Acceso zero-knowledge con shader WebGL2 adaptativo (Modo oscuro y Modo claro)

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-auth-dark.png" alt="Pantalla de registro de Klaveo en modo oscuro con fondo animado WebGL2 verde bosque" width="100%" />
      <br />
      <sub><strong>Registro zero-knowledge (Modo oscuro)</strong> — Fondo WebGL2 verde esmeralda, selector de idioma y tema.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-auth-light.png" alt="Pantalla de inicio de sesión de Klaveo en modo claro" width="100%" />
      <br />
      <sub><strong>Inicio de sesión (Modo claro)</strong> — Contraste optimizado y superficie clara sobre humo salvia suave.</sub>
    </td>
  </tr>
</table>

### Bóveda de tres columnas y Autenticador 2FA interno

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-vault-dark.png" alt="Bóveda principal de Klaveo con detalle de credenciales y TOTP integrado" width="100%" />
      <br />
      <sub><strong>Bóveda cifrada (3 columnas)</strong> — Etiquetas 2FA en línea, previsualización del siguiente código TOTP y alertas Watchtower.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-authenticator-dark.png" alt="Autenticador 2FA interno de Klaveo con anillos de cuenta atrás en vivo" width="100%" />
      <br />
      <sub><strong>Autenticador 2FA interno</strong> — Códigos RFC 6238 en vivo, captura por cámara/portapapeles e importación desde Google Authenticator.</sub>
    </td>
  </tr>
</table>

### Informe de salud, Consola de administración y Portal de documentación

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-health-dark.png" alt="Informe de salud de la bóveda con indicador radial ScoreGauge y comprobación HIBP" width="100%" />
      <br />
      <sub><strong>Informe de salud local</strong> — Puntuación radial <code>ScoreGauge</code>, detección de reutilización, HTTP inseguro y brechas HIBP k-anonymity.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/screenshot-admin-dark.png" alt="Consola de administración empresarial de Klaveo" width="100%" />
      <br />
      <sub><strong>Consola de administración</strong> — Cumplimiento de organización, adopción de 2FA, colecciones cifradas, SSO/SCIM y auditoría.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./docs/assets/screenshot-docs-dark.png" alt="Portal de documentación técnica de Klaveo" width="84%" />
      <br />
      <sub><strong>Portal de documentación (<code>@klaveo/docs</code>)</strong> — Guías operativas con búsqueda instantánea, arquitectura criptográfica y runbooks.</sub>
    </td>
  </tr>
</table>

---

## Capacidades principales

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/Criptografía-Zero--Knowledge-143B2A?style=flat-square&logo=gnupg&logoColor=E9BA17" alt="Criptografía Zero-Knowledge" />
      <br /><br />
      <strong>Cifrado autenticado extremo a extremo</strong>
      <ul>
        <li>Derivación de clave maestra en cliente con <strong>Argon2id (WASM)</strong> y expansión mediante <strong>HKDF-SHA-256</strong>.</li>
        <li>Cifrado simétrico <strong>AES-256-GCM</strong> con <em>Associated Authenticated Data (AAD)</em> por usuario, elemento y revisión.</li>
        <li>Intercambio de claves de organización con <strong>RSA-OAEP-4096</strong> para compartir colecciones sin exponer secretos al servidor.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/2FA_Interno-TOTP_%2B_Captura_QR-143B2A?style=flat-square&logo=authy&logoColor=2E8B63" alt="Autenticador 2FA interno" />
      <br /><br />
      <strong>Autenticador 2FA integrado y sin coste adicional</strong>
      <ul>
        <li>Generador <strong>TOTP RFC 6238</strong> con anillo de cuenta atrás y previsualización del siguiente código.</li>
        <li>Captura QR local desde <strong>cámara</strong>, <strong>imagen pegada desde el portapapeles</strong> o <strong>escaneo directo de la pestaña activa</strong> desde la extensión.</li>
        <li>Decodificador nativo de lotes <code>otpauth-migration://</code> de <strong>Google Authenticator</strong>.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/Productividad-Teclado_%26_Privacidad-143B2A?style=flat-square&logo=gnubash&logoColor=FFFFFF" alt="Productividad y privacidad" />
      <br /><br />
      <strong>Flujo ágil orientado a teclado</strong>
      <ul>
        <li>Paleta de comandos (<code>Ctrl+K</code>), visor de atajos (<code>?</code>) y <strong>Modo privacidad</strong> con desenfoque instantáneo (<code>Ctrl+Shift+B</code>).</li>
        <li>Copia segura con <strong>borrado automático del portapapeles</strong> y confirmación visual animada.</li>
        <li>Generador avanzado de contraseñas de alta entropía y <strong>frases de paso en español e inglés</strong>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/Compartición-Envíos_Efímeros-143B2A?style=flat-square&logo=minutemailer&logoColor=E9BA17" alt="Envíos efímeros" />
      <br /><br />
      <strong>Envíos temporales cifrados en cliente</strong>
      <ul>
        <li>Comparte textos o credenciales mediante enlaces <code>/send/:id#&lt;clave&gt;</code> con expiración por fecha y límite de vistas.</li>
        <li>La clave de descifrado viaja únicamente en el <strong>fragmento <code>#</code> de la URL</strong> y nunca se envía al servidor HTTP.</li>
        <li>Protección opcional por contraseña adicional y revocación inmediata desde la bóveda.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/Extensión_MV3-Autofill_Inteligente-143B2A?style=flat-square&logo=googlechrome&logoColor=FFFFFF" alt="Extensión MV3" />
      <br /><br />
      <strong>Extensión nativa para Opera GX, Chrome, Edge y Firefox</strong>
      <ul>
        <li>Disparador inline aislado en <strong>Shadow DOM</strong> directamente sobre campos de inicio de sesión.</li>
        <li>Autorrelleno inteligente de códigos OTP tanto en campos únicos como en <strong>cuadrículas de 6 a 8 cajas</strong>.</li>
        <li>Alta rápida desde el popup, contador en vivo por pestaña, menú contextual 2FA y atajos de teclado globales.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <img src="https://img.shields.io/badge/Empresa-SSO_%7C_SCIM_%7C_Auditoría-143B2A?style=flat-square&logo=okta&logoColor=FFFFFF" alt="Funciones empresariales" />
      <br /><br />
      <strong>Gobierno corporativo y cumplimiento RGPD</strong>
      <ul>
        <li>Organizaciones, grupos, colecciones cifradas y control de acceso granular por roles (RBAC).</li>
        <li>Soporte preparado para <strong>SSO (OIDC y SAML 2.0)</strong>, aprovisionamiento <strong>SCIM 2.0</strong> y políticas de higiene.</li>
        <li>Registro de auditoría exportable y copias de seguridad cifradas automáticamente con <strong>age</strong>.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Arquitectura zero-knowledge

El siguiente diagrama resume la jerarquía criptográfica que garantiza que el servidor de Klaveo no pueda leer ni alterar los secretos del usuario:

```mermaid
flowchart LR
  MP["Contraseña maestra (solo en cliente)"] -->|"Argon2id (WASM)"| MK["Master Key (256 bits)"]
  MK -->|"HKDF-SHA-256 (auth)"| AH["Master Password Hash"]
  MK -->|"HKDF-SHA-256 (enc)"| SK["Stretched Master Key"]

  AH -->|"Autenticación TLS + verificación servidor"| API["API Fastify + PostgreSQL 16"]
  SK -->|"Envuelve / Desenvuelve"| VK["Symmetric Vault Key (AES-256-GCM)"]
  VK -->|"Cifra con AAD (usuario + item + rev)"| CIPHER["Elementos cifrados + Secretos TOTP"]
  VK -->|"Protege clave privada"| RSA["Par RSA-OAEP-4096"]
  RSA -->|"Comparte Org Key"| ORG["Colecciones de Organización"]

  CIPHER -->|"Solo texto cifrado + IV + tag"| API
  ORG -->|"Claves envueltas por miembro"| API
```

Para consultar vectores de prueba, especificación de sobres cifrados y análisis de amenazas, revisa [docs/diseno-criptografico.md](./docs/diseno-criptografico.md) y [docs/modelo-de-amenazas.md](./docs/modelo-de-amenazas.md).

---

## Klaveo vs Bitwarden

| Capacidad | Klaveo (Self-Hosted) | Bitwarden |
| :--- | :--- | :--- |
| **Autenticador 2FA TOTP integrado en bóveda** | **Incluido sin coste** | Plan Premium / de pago |
| **Captura QR 2FA desde cámara, portapapeles y pestaña web** | **Incluido** (web + extensión MV3) | Solo app móvil |
| **Importación directa de Google Authenticator (`otpauth-migration://`)** | **Incluido** (decodificador local) | Requiere exportación manual |
| **Autorrelleno de códigos OTP en cuadrículas de 6-8 cajas** | **Incluido** en extensión MV3 | Copia al portapapeles |
| **Envíos temporales zero-knowledge (`/send/:id#<clave>`)** | **Incluido** (clave en fragmento) | Limitado en plan gratuito |
| **Informe de salud local + comprobación HIBP k-anonymity** | **Incluido** | Plan Premium / de pago |
| **Modo privacidad con desenfoque instantáneo (`Ctrl+Shift+B`)** | **Incluido** | No disponible de serie |
| **Organizaciones, colecciones cifradas, SSO y SCIM** | **Incluido en el monorepo** | Planes Teams / Enterprise |
| **Despliegue ligero en un comando (Docker + Caddy HTTPS)** | **Incluido** (`infra/scripts/install.sh`) | Requiere stack más pesado |
| **Licencia open-source** | **AGPL-3.0-only** | Mixta (AGPL / licencia comercial) |

---

## Stack tecnológico

<p>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React_19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Framer_Motion-0055FF?style=for-the-badge&logo=framer&logoColor=white" alt="Framer Motion" />
  <img src="https://img.shields.io/badge/Radix_UI-161618?style=for-the-badge&logo=radixui&logoColor=white" alt="Radix UI" />
  <img src="https://img.shields.io/badge/Lucide_Icons-F56565?style=for-the-badge&logo=lucide&logoColor=white" alt="Lucide Icons" />
  <img src="https://img.shields.io/badge/WebGL2-990000?style=for-the-badge&logo=webgl&logoColor=white" alt="WebGL2" />
</p>
<p>
  <img src="https://img.shields.io/badge/Fastify_5-000000?style=for-the-badge&logo=fastify&logoColor=white" alt="Fastify 5" />
  <img src="https://img.shields.io/badge/PostgreSQL_16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white" alt="Zod" />
  <img src="https://img.shields.io/badge/TanStack_Query-FF4154?style=for-the-badge&logo=reactquery&logoColor=white" alt="TanStack Query" />
  <img src="https://img.shields.io/badge/WXT_Manifest_V3-143B2A?style=for-the-badge&logo=googlechrome&logoColor=white" alt="WXT Manifest V3" />
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/Caddy-1F88C0?style=for-the-badge&logo=caddy&logoColor=white" alt="Caddy" />
</p>

---

## Extensión de navegador (MV3)

La extensión de Klaveo está construida con **WXT** sobre **Manifest V3** y es compatible con **Opera GX**, **Opera**, **Google Chrome**, **Microsoft Edge**, **Brave** y **Mozilla Firefox**.

### Compilación e instalación local

```bash
# Compilar la extensión para navegadores Chromium / Opera GX
pnpm --filter @klaveo/extension build

# Generar paquetes distribuibles ZIP para tiendas
pnpm ext:zip:chrome
pnpm ext:zip:firefox
```

Para cargarla en **Opera GX / Chrome / Edge**:
1. Abre `opera://extensions` o `chrome://extensions`.
2. Activa el **Modo desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona la carpeta `apps/extension/.output/chrome-mv3`.

### Atajos de teclado

| Entorno | Atajo | Acción |
| :--- | :--- | :--- |
| **Bóveda Web** | `Ctrl+K` / `Cmd+K` | Abrir la paleta de comandos y búsqueda instantánea |
| **Bóveda Web** | `Ctrl+Shift+B` | Activar o desactivar el Modo privacidad (desenfoque de secretos) |
| **Bóveda Web** | `?` | Mostrar el diálogo interactivo de atajos de teclado |
| **Extensión MV3** | `Ctrl+Shift+Y` | Abrir el popup de Klaveo |
| **Extensión MV3** | `Ctrl+Shift+L` | Autorrellenar credenciales en la pestaña activa |
| **Extensión MV3** | `Ctrl+Shift+9` | Bloquear la bóveda inmediatamente |

---

## Estructura del monorepo

```text
Klaveo/
├─ apps/
│  ├─ api/        # Backend Fastify 5 + Zod + PostgreSQL 16 + pg-boss + modo desarrollo persistente
│  ├─ web/        # Cliente web React 19 + Vite + TanStack Query + Tailwind + Autenticador 2FA
│  ├─ admin/      # Consola de administración para organizaciones, políticas, SSO/SCIM y auditoría
│  ├─ extension/  # Extensión Manifest V3 (Opera GX, Chrome, Edge y Firefox) con WXT y Shadow DOM
│  └─ docs/       # Portal de documentación técnica y guías de operación
├─ packages/
│  ├─ crypto/     # Criptografía cliente (Argon2id WASM, HKDF, AES-256-GCM, RSA-OAEP, TOTP RFC 6238)
│  ├─ shared/     # Esquemas Zod, i18n (es, en, ca), coincidencia URI, HIBP e importadores
│  ├─ ui/         # Sistema de diseño verde bosque sobre Radix UI, Framer Motion, WebGL2 y Lucide
│  ├─ sdk/        # Cliente tipado de API con refresco de sesión e idempotencia
│  └─ config/     # Configuraciones compartidas de TypeScript y Tailwind
├─ docs/          # Especificación criptográfica, amenazas, cumplimiento RGPD, migración y capturas
├─ infra/
│  ├─ docker/     # Dockerfiles multi-etapa endurecidos (API y copias cifradas con age)
│  ├─ caddy/      # Caddyfile con CSP estricta, HSTS y cabeceras de seguridad
│  └─ scripts/    # Instalación en un comando, copias cifradas y restauración
└─ tests/         # Pruebas E2E (Playwright), corpus de importación y pruebas de carga
```

---

## Inicio rápido en desarrollo

Requisitos: **Node.js 22+**, **pnpm 10+** y **Docker** (opcional para PostgreSQL 16 y Mailpit; en desarrollo la API también cuenta con almacenamiento local persistente en disco).

```bash
# 1. Clonar e instalar dependencias del monorepo
git clone https://github.com/Ignaciobrenas/Klaveo.git
cd Klaveo
pnpm install

# 2. (Opcional) Levantar PostgreSQL 16 y Mailpit en segundo plano
docker compose -f docker-compose.dev.yml up -d
pnpm db:migrate

# 3. Iniciar API (3000), Web (5173), Admin (5174) y Docs (5175)
pnpm dev
```

| Servicio | URL local | Descripción |
| :--- | :--- | :--- |
| **Cliente Web y Bóveda** | `http://localhost:5173` | Bóveda personal, Autenticador 2FA, Envíos temporales y Salud |
| **Consola de Administración** | `http://localhost:5174` | Gestión de organización, políticas, miembros, SSO y SCIM |
| **Portal de Documentación** | `http://localhost:5175` | Documentación técnica interactiva con búsqueda |
| **API Zero-Knowledge** | `http://localhost:3000` | Backend REST Fastify 5 con estado en `/health` |

---

## Despliegue auto-alojado

Para desplegar Klaveo en producción con **HTTPS automático (Caddy)**, **PostgreSQL 16** y **copias de seguridad cifradas con `age`**:

```bash
# Configurar variables de entorno a partir de la plantilla
cp .env.example .env

# O ejecutar el asistente de instalación de un comando
bash infra/scripts/install.sh

# Alternativamente, arrancar el stack de producción con Docker Compose
docker compose up -d
```

Consulta la guía operativa y procedimientos de restauración en [docs/runbooks.md](./docs/runbooks.md).

---

## Comandos del workspace

| Comando | Descripción |
| :--- | :--- |
| `pnpm dev` | Ejecuta en paralelo API, Web, Admin y Docs con recarga en caliente |
| `pnpm build` | Compila todos los paquetes y aplicaciones en el orden del grafo Turborepo |
| `pnpm test` | Ejecuta pruebas unitarias, vectores criptográficos RFC, propiedades e integración |
| `pnpm typecheck` | Verifica tipado TypeScript estricto en todo el monorepo |
| `pnpm lint` | Analiza estilo y reglas estáticas con ESLint |
| `pnpm ext:zip:chrome` | Empaqueta la extensión Manifest V3 para Chrome, Opera GX y Edge |
| `pnpm ext:zip:firefox` | Empaqueta la extensión Manifest V3 para Mozilla Firefox |

---

## Documentación técnica

- [Diseño criptográfico](./docs/diseno-criptografico.md) — Jerarquía de claves, parámetros Argon2id, AAD y vectores de verificación.
- [Modelo de amenazas](./docs/modelo-de-amenazas.md) — Supuestos de confianza, mitigaciones y límites del servidor.
- [RGPD y cumplimiento](./docs/rgpd-y-cumplimiento.md) — Minimización de datos, residencia en UE y auditoría.
- [Guías de migración](./docs/guias-migracion.md) — Importación desde Bitwarden, 1Password, KeePass y Google Authenticator.
- [Runbooks de operación](./docs/runbooks.md) — Copias cifradas con `age`, rotación de secretos y recuperación ante desastres.
- [Registro de cambios](./CHANGELOG.md) — Historial de versiones y mejoras publicadas.

---

## Seguridad y licencia

Si descubres una vulnerabilidad de seguridad, sigue el canal de divulgación responsable descrito en [SECURITY.md](./SECURITY.md). Las guías de estilo, ramas y pruebas para colaborar están detalladas en [CONTRIBUTING.md](./CONTRIBUTING.md).

Distribuido bajo licencia **[AGPL-3.0-only](./LICENSE)**.
