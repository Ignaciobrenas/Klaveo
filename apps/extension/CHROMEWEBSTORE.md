# Publicación en tiendas de extensiones — Klaveo

Documento de referencia para Chrome Web Store, Firefox Add-ons (AMO) y Microsoft Edge Add-ons.
Última actualización: 2026-12-15.

## Información de ficha

- **Nombre:** Klaveo — Gestor de contraseñas
- **Versión:** 1.0.0
- **Categoría:** Productividad / Privacidad y seguridad
- **Resumen corto:** Guarda, genera y rellena contraseñas, tarjetas, identidades y códigos 2FA TOTP en tu bóveda cifrada Klaveo.
- **Descripción:**
  Klaveo protege tus credenciales y las de tu equipo con cifrado de extremo a extremo directamente en tu navegador. Rellena automáticamente accesos, tarjetas de pago, identidades y códigos de verificación en dos pasos (2FA TOTP) sin exponer tus secretos al servidor.

  Funciones principales:
  - Coincidencia segura de dominios y protección frente a formularios ocultos o sitios HTTP sin cifrar.
  - Autorrelleno en un clic o con atajos de teclado (`Ctrl+Shift+L` con ciclado entre cuentas y `Ctrl+Shift+9` para códigos 2FA).
  - Soporte completo para accesos, tarjetas de pago, identidades personales, notas seguras y campos personalizados.
  - Autenticador TOTP integrado con vista previa del siguiente código, captura local de códigos QR 2FA desde la página y relleno en cuadros OTP divididos.
  - Generador de contraseñas aleatorias y frases memorables con historial persistente e indicador de fortaleza.
  - Desbloqueo rápido opcional con PIN cifrado (con límite de intentos) y bloqueo o cierre de sesión automático por inactividad o suspensión del equipo.
  - Avisos inteligentes para guardar credenciales nuevas o actualizar contraseñas modificadas, incluso tras redirecciones.
  - Limpieza automática del portapapeles con cuenta atrás visible y modo sin conexión con sincronización automática al reconectar.

## Justificación de permisos

| Permiso | Justificación clara para revisión |
|---|---|
| `storage` | Guarda las preferencias del usuario, la caché cifrada de la bóveda para uso sin conexión y la sesión desbloqueada en almacenamiento temporal hasta el bloqueo o cierre del navegador. |
| `alarms` | Programa el bloqueo o cierre de sesión automático de la bóveda al cumplirse el tiempo de inactividad configurado. |
| `contextMenus` | Añade accesos rápidos en el menú contextual para rellenar credenciales o códigos 2FA, copiar campos, generar una contraseña segura o capturar un código QR 2FA visible en la página bajo demanda. |
| `idle` | Detecta el bloqueo o suspensión del equipo para proteger la bóveda automáticamente si el usuario activa dicha opción. |
| `tabs` | Consulta la URL de la pestaña activa únicamente para mostrar el número de coincidencias y sugerir las credenciales del sitio abierto en el popup o ventana emergente. |
| `clipboardWrite` | Permite copiar usuarios, contraseñas, datos de tarjetas, identidades y códigos TOTP al portapapeles y vaciarlo automáticamente tras el plazo configurado. |
| `sidePanel` | Permite abrir la bóveda de Klaveo en el panel lateral persistente del navegador bajo demanda del usuario para gestionar accesos, tarjetas o códigos 2FA sin cerrar la vista al interactuar con la página. |
| `host_permissions` (`localhost`, `127.0.0.1`) | Permite conectar con instancias locales autoalojadas de Klaveo durante despliegue o pruebas. |
| `optional_host_permissions` | Permite rellenar formularios de inicio de sesión, tarjetas, identidades y códigos 2FA o capturar códigos QR en los sitios web donde el usuario interactúa con Klaveo. |

## Política de privacidad

- **Recopilación de datos:** Klaveo no recopila historial de navegación, analíticas de comportamiento ni telemetría publicitaria.
- **Procesamiento local:** El cifrado y descifrado de la bóveda, la verificación de PIN, la generación de contraseñas y la lectura de códigos QR 2FA se ejecutan íntegramente en el dispositivo del usuario.
- **Comunicación de red:** La extensión únicamente se comunica con la URL del servidor Klaveo configurada explícitamente por el usuario o su organización.

## Historial de versiones

- **1.0.0** — Lanzamiento inicial con bóveda cifrada de extremo a extremo, autorrelleno de accesos/tarjetas/identidades/2FA, captura local de QR, generador persistente, PIN cifrado, modo offline con cola de sincronización y compatibilidad con Chrome, Edge y Firefox (Manifest V3).

## Artefactos de publicación

- Chromium / Edge: `pnpm ext:zip:chrome`
- Firefox AMO (con `gecko.id = klaveo@klaveo.dev` y archivo fuente): `pnpm ext:zip:firefox`
