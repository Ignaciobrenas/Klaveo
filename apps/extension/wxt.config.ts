// Configuracion WXT para compilaciones Manifest V3 en Chrome, Edge y Firefox
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: ({ browser }) => ({
    name: "Klaveo — Gestor de contraseñas",
    description:
      "Bóveda zero-knowledge con autorrelleno seguro de accesos, tarjetas e identidades, generador y códigos 2FA TOTP.",
    version: "1.0.0",
    icons: {
      16: "icon/16.png",
      32: "icon/32.png",
      48: "icon/48.png",
      128: "icon/128.png",
    },
    action: {
      default_title: "Klaveo",
      default_icon: {
        16: "icon/16.png",
        32: "icon/32.png",
        48: "icon/48.png",
      },
    },
    permissions: [
      "storage",
      "alarms",
      "contextMenus",
      "idle",
      "tabs",
      "clipboardWrite",
      ...(browser === "firefox" ? [] : ["sidePanel"]),
    ],
    ...(browser === "firefox"
      ? {
          sidebar_action: {
            default_panel: "popup.html",
            default_title: "Klaveo",
            default_icon: {
              16: "icon/16.png",
              32: "icon/32.png",
              48: "icon/48.png",
            },
          },
        }
      : {
          side_panel: {
            default_path: "popup.html",
          },
        }),
    host_permissions: ["http://localhost/*", "http://127.0.0.1/*"],
    optional_host_permissions: ["https://*/*", "http://*/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    commands: {
      _execute_action: {
        suggested_key: { default: "Ctrl+Shift+Y" },
        description: "Abrir bóveda Klaveo",
      },
      "klaveo-autofill": {
        suggested_key: { default: "Ctrl+Shift+L" },
        description: "Rellenar credenciales en la pestaña activa",
      },
      "klaveo-fill-2fa": {
        suggested_key: { default: "Ctrl+Shift+9" },
        description: "Rellenar código 2FA TOTP en la pestaña activa",
      },
    },
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "klaveo@klaveo.dev",
              strict_min_version: "121.0",
            },
          },
        }
      : {}),
  }),
});
