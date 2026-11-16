// Service worker / background sin estado en memoria volatil (usa storage.session y alarms)
import { generatePassword, generateTotp } from "@klaveo/crypto";
import { matchUri, migrateExtensionSettings } from "@klaveo/shared";
import {
  type ExtensionCipherEntry,
  type ExtensionMessage,
  LOCAL_STORAGE_KEYS,
  SESSION_STORAGE_KEYS,
} from "../lib/messages";

const LOCK_ALARM_NAME = "klaveo-auto-lock";

const DEMO_EXTENSION_ITEMS: ExtensionCipherEntry[] = [
  {
    id: "ext-1",
    type: "login",
    favorite: true,
    data: {
      name: "GitHub",
      notes: "Cuenta de organizacion",
      customFields: [],
      login: {
        username: "ignacio@empresa.es",
        password: "Abeto#Esmeralda9-Bosque!",
        totpSecret: "JBSWY3DPEHPK3PXP",
        uris: [{ uri: "https://github.com", match: "domain" }],
      },
    },
  },
  {
    id: "ext-2",
    type: "login",
    favorite: false,
    data: {
      name: "AWS Consola",
      notes: "Acceso IAM produccion",
      customFields: [],
      login: {
        username: "admin@empresa.es",
        password: "Pino!Cuarzo48-Selva26",
        uris: [{ uri: "https://console.aws.amazon.com", match: "domain" }],
      },
    },
  },
  {
    id: "ext-3",
    type: "login",
    favorite: false,
    data: {
      name: "Figma",
      notes: "Equipo de diseno",
      customFields: [],
      login: {
        username: "diseno@empresa.es",
        password: "Musgo-Salvia7-Menta!",
        uris: [{ uri: "https://www.figma.com", match: "domain" }],
      },
    },
  },
];

async function getSettings() {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.SETTINGS);
  return migrateExtensionSettings(stored[LOCAL_STORAGE_KEYS.SETTINGS]);
}

async function scheduleAutoLock(): Promise<void> {
  const settings = await getSettings();
  await browser.alarms.clear(LOCK_ALARM_NAME);
  if (settings.lockTimeoutMinutes > 0) {
    await browser.alarms.create(LOCK_ALARM_NAME, {
      delayInMinutes: settings.lockTimeoutMinutes,
    });
  }
}

async function lockVaultNow(): Promise<void> {
  await browser.storage.session.set({
    [SESSION_STORAGE_KEYS.UNLOCKED]: false,
    [SESSION_STORAGE_KEYS.ITEMS]: [],
  });
  await browser.action.setBadgeText({ text: "" });
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    const existing = await browser.storage.local.get(LOCAL_STORAGE_KEYS.VAULT_ITEMS);
    if (!existing[LOCAL_STORAGE_KEYS.VAULT_ITEMS]) {
      await browser.storage.local.set({
        [LOCAL_STORAGE_KEYS.VAULT_ITEMS]: DEMO_EXTENSION_ITEMS,
        [LOCAL_STORAGE_KEYS.USER_EMAIL]: "ignacio@empresa.es",
      });
    }

    await browser.contextMenus.removeAll();
    browser.contextMenus.create({
      id: "klaveo-fill",
      title: "Rellenar credenciales con Klaveo",
      contexts: ["editable"],
    });
    browser.contextMenus.create({
      id: "klaveo-generate",
      title: "Generar y copiar contraseña segura",
      contexts: ["editable", "page"],
    });
  });

  // Bloqueo por alarma de inactividad
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === LOCK_ALARM_NAME) {
      await lockVaultNow();
    }
  });

  // Bloqueo al suspender o bloquear el equipo
  browser.idle.onStateChanged.addListener(async (state) => {
    if (state === "locked") {
      const settings = await getSettings();
      if (settings.lockOnSystemSuspend) {
        await lockVaultNow();
      }
    }
  });

  // Menu contextual con confirmacion visual en la pestana activa
  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id || !tab.url) return;
    if (info.menuItemId === "klaveo-generate") {
      const pw = generatePassword({
        length: 20,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: true,
      });
      await browser.tabs.sendMessage(tab.id, {
        type: "SHOW_TOAST",
        message: `Contraseña generada: ${pw.slice(0, 6)}... (usa el popup para copiar)`,
      });
      return;
    }

    if (info.menuItemId === "klaveo-fill") {
      const sess = await browser.storage.session.get([
        SESSION_STORAGE_KEYS.UNLOCKED,
        SESSION_STORAGE_KEYS.ITEMS,
      ]);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await browser.tabs.sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde el icono de la barra para rellenar.",
        });
        return;
      }
      const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
      const match = items.find((it) =>
        it.data.login?.uris.some((u) => matchUri(u.uri, tab.url!, u.match)),
      );
      if (!match?.data.login) {
        await browser.tabs.sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "No hay credenciales guardadas para este sitio.",
        });
        return;
      }
      const totp = match.data.login.totpSecret
        ? (await generateTotp({ secret: match.data.login.totpSecret })).code
        : undefined;
      await browser.tabs.sendMessage(tab.id, {
        type: "FILL_CREDENTIALS",
        username: match.data.login.username,
        password: match.data.login.password,
        totp,
      });
    }
  });

  // Manejador asincrono tipado de mensajes
  browser.runtime.onMessage.addListener((rawMsg: unknown, _sender, sendResponse) => {
    const message = rawMsg as ExtensionMessage;
    (async () => {
      if (message.type === "GET_STATUS") {
        const [sess, loc] = await Promise.all([
          browser.storage.session.get([SESSION_STORAGE_KEYS.UNLOCKED, SESSION_STORAGE_KEYS.ITEMS]),
          browser.storage.local.get(LOCAL_STORAGE_KEYS.USER_EMAIL),
        ]);
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        sendResponse({
          unlocked: Boolean(sess[SESSION_STORAGE_KEYS.UNLOCKED]),
          email: (loc[LOCAL_STORAGE_KEYS.USER_EMAIL] as string) || "ignacio@empresa.es",
          itemCount: items.length,
        });
        return;
      }

      if (message.type === "UNLOCK_VAULT") {
        const loc = await browser.storage.local.get(LOCAL_STORAGE_KEYS.VAULT_ITEMS);
        const items = (loc[LOCAL_STORAGE_KEYS.VAULT_ITEMS] ?? DEMO_EXTENSION_ITEMS) as ExtensionCipherEntry[];
        await browser.storage.session.set({
          [SESSION_STORAGE_KEYS.UNLOCKED]: true,
          [SESSION_STORAGE_KEYS.ITEMS]: items,
        });
        await scheduleAutoLock();
        sendResponse({ unlocked: true, count: items.length });
        return;
      }

      if (message.type === "LOCK_VAULT") {
        await lockVaultNow();
        sendResponse({ unlocked: false });
        return;
      }

      if (message.type === "GET_MATCHES_FOR_URL") {
        const settings = await getSettings();
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.ITEMS,
        ]);
        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
          sendResponse({ unlocked: false, matches: [], all: [] });
          return;
        }
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        const matches = items.filter((it) =>
          it.data.login?.uris.some((u) =>
            matchUri(u.uri, message.url, u.match ?? settings.defaultUriMatch),
          ),
        );
        sendResponse({ unlocked: true, matches, all: items });
        return;
      }

      if (message.type === "FILL_ACTIVE_TAB") {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        const sess = await browser.storage.session.get(SESSION_STORAGE_KEYS.ITEMS);
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        const entry = items.find((i) => i.id === message.entryId);
        if (tab?.id && entry?.data.login) {
          const totp = entry.data.login.totpSecret
            ? (await generateTotp({ secret: entry.data.login.totpSecret })).code
            : undefined;
          await browser.tabs.sendMessage(tab.id, {
            type: "FILL_CREDENTIALS",
            username: entry.data.login.username,
            password: entry.data.login.password,
            totp,
          });
          await scheduleAutoLock();
          sendResponse({ ok: true, totpCopied: Boolean(totp) });
          return;
        }
        sendResponse({ ok: false });
        return;
      }

      if (message.type === "SAVE_DETECTED_LOGIN") {
        const loc = await browser.storage.local.get(LOCAL_STORAGE_KEYS.VAULT_ITEMS);
        const items = (loc[LOCAL_STORAGE_KEYS.VAULT_ITEMS] ?? []) as ExtensionCipherEntry[];
        const host = new URL(message.url).hostname;
        const next: ExtensionCipherEntry = {
          id: crypto.randomUUID(),
          type: "login",
          favorite: false,
          data: {
            name: host,
            notes: "Guardado desde la extension Klaveo",
            customFields: [],
            login: {
              username: message.username,
              password: message.password,
              uris: [{ uri: message.url, match: "domain" }],
            },
          },
        };
        const updated = [next, ...items];
        await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.VAULT_ITEMS]: updated });
        await browser.storage.session.set({ [SESSION_STORAGE_KEYS.ITEMS]: updated });
        sendResponse({ saved: true, id: next.id });
        return;
      }

      if (message.type === "GET_SETTINGS") {
        sendResponse(await getSettings());
        return;
      }

      if (message.type === "UPDATE_SETTINGS") {
        const migrated = migrateExtensionSettings(message.settings);
        await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.SETTINGS]: migrated });
        await scheduleAutoLock();
        sendResponse(migrated);
        return;
      }
    })();
    return true;
  });
});
