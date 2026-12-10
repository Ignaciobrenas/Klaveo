# Publicación en tiendas de extensiones — Klaveo

Documento de referencia para Chrome Web Store, Firefox Add-ons (AMO) y Microsoft Edge Add-ons.

## Información de ficha

- **Nombre:** Klaveo — Gestor de contraseñas y autenticador 2FA
- **Versión:** 1.0.0
- **Categoría:** Productividad / Privacidad y seguridad
- **Resumen corto:** Guarda, genera y rellena contraseñas y códigos 2FA TOTP, y captura códigos QR 2FA directamente desde la página en tu bóveda cifrada Klaveo.
- **Descripción:**
  Klaveo te permite acceder a las contraseñas de tu equipo, rellenar formularios de inicio de sesión y completar códigos de verificación en dos pasos directamente desde el navegador sin exponer secretos al servidor. Incluye coincidencia segura de dominios, generador de contraseñas aleatorias y frases, autenticador TOTP integrado con vista previa del siguiente código, captura local de códigos QR 2FA en páginas de configuración, relleno automático en campos OTP de múltiples cajas, bloqueo automático por inactividad y avisos para guardar accesos nuevos.

## Justificación de permisos

| Permiso | Justificación clara para revisión |
|---|---|
| `storage` | Guarda localmente las preferencias del usuario y mantiene la sesión desbloqueada en almacenamiento de sesión efímero hasta cerrar el navegador. |
| `alarms` | Programa el bloqueo automático de la bóveda cuando se supera el tiempo de inactividad configurado. |
| `contextMenus` | Añade opciones en el menú contextual para rellenar credenciales, generar una contraseña segura o capturar un código QR 2FA visible en la página bajo demanda del usuario. |
| `idle` | Detecta el bloqueo o suspensión del equipo para bloquear la bóveda automáticamente si la opción está activa. |
| `tabs` | Lee la URL de la pestaña activa únicamente para mostrar las credenciales que coinciden con el sitio abierto en el popup. |
| `clipboardWrite` | Permite copiar usuarios, contraseñas y códigos TOTP al portapapeles y limpiarlos tras el tiempo configurado. |
| `optional_host_permissions` | Permite rellenar formularios de inicio de sesión y 2FA o capturar códigos QR únicamente en los sitios web donde el usuario otorga permiso. |

## Política de privacidad

- **Recopilación de datos:** Klaveo no recopila historial de navegación, analíticas de uso ni telemetría publicitaria.
- **Procesamiento local:** Tanto el cifrado/descifrado de la bóveda como la lectura de códigos QR 2FA se ejecutan íntegramente en el dispositivo del usuario.
- **Comunicación de red:** La extensión únicamente se comunica con la URL de servidor Klaveo configurada explícitamente por el usuario o su organización.

## Artefactos de publicación

- Chromium / Edge: `pnpm ext:zip:chrome`
- Firefox AMO (con `gecko.id = klaveo@klaveo.dev` y archivo fuente): `pnpm ext:zip:firefox`
