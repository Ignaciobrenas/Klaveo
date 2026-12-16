// Service worker / background zero-knowledge sin datos mockeados (cifrado real AES-256-GCM + sync API)
import {
  base64UrlToBytes,
  buildCipherAad,
  bytesToBase64Url,
  createCipherKey,
  createKdfParams,
  decryptBytes,
  decryptJson,
  deriveMasterKeys,
  encryptJson,
  generatePassword,
  generateProtectedUserKey,
  generateTotp,
  generateUserRsaKeyPair,
  importSymmetricKey,
  type KdfParams,
  parseAnyOtpAuthInput,
  unwrapCipherKey,
} from "@klaveo/crypto";
import { KlaveoClient } from "@klaveo/sdk";
import { type DecryptedCipherData, matchUri, migrateExtensionSettings } from "@klaveo/shared";
import {
  type AuthActionResponse,
  type CaptureQrResponse,
  type ExtensionCipherEntry,
  type ExtensionMessage,
  type InlineMatchSummary,
  LOCAL_STORAGE_KEYS,
  SESSION_STORAGE_KEYS,
} from "../lib/messages";

const LOCK_ALARM_NAME = "klaveo-auto-lock";

interface EncryptedExtensionVault {
  version: 1;
  userId: string;
  email: string;
  name: string;
  kdfParams: KdfParams;
  authHashCheck: string;
  protectedUserKey: string;
  publicKey: string;
  protectedPrivateKey: string;
  ciphers: Array<{
    id: string;
    type: ExtensionCipherEntry["type"];
    favorite: boolean;
    keyEnc: string;
    dataEnc: string;
  }>;
}

async function getSettings() {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.SETTINGS);
  return migrateExtensionSettings(stored[LOCAL_STORAGE_KEYS.SETTINGS]);
}

async function getEncryptedVault(): Promise<EncryptedExtensionVault | null> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT);
  const raw = stored[LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT] as EncryptedExtensionVault | undefined;
  return raw && raw.version === 1 ? raw : null;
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
    [SESSION_STORAGE_KEYS.USER_KEY_B64]: null,
    [SESSION_STORAGE_KEYS.USER_ID]: null,
    [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: null,
    [SESSION_STORAGE_KEYS.REFRESH_TOKEN]: null,
    [SESSION_STORAGE_KEYS.CONNECTED]: false,
  });
  await browser.action.setBadgeText({ text: "" });
}

/**
 * Actualiza el contador verde de coincidencias en el icono de la barra para la pestana activa.
 */
async function updateBadgeForTab(tabId: number, url?: string): Promise<void> {
  if (!url || (!url.startsWith("http://") && !url.startsWith("https://"))) {
    await browser.action.setBadgeText({ text: "", tabId }).catch(() => undefined);
    return;
  }
  const sess = await browser.storage.session.get([
    SESSION_STORAGE_KEYS.UNLOCKED,
    SESSION_STORAGE_KEYS.ITEMS,
  ]);
  if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
    await browser.action.setBadgeText({ text: "", tabId }).catch(() => undefined);
    return;
  }
  const settings = await getSettings();
  const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
  const count = items.filter((it) =>
    it.data.login?.uris.some((u) => matchUri(u.uri, url, u.match ?? settings.defaultUriMatch)),
  ).length;

  await browser.action.setBadgeBackgroundColor({ color: "#2E8B62", tabId }).catch(() => undefined);
  await browser.action
    .setBadgeText({ text: count > 0 ? String(count) : "", tabId })
    .catch(() => undefined);
}

async function refreshActiveTabBadge(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    await updateBadgeForTab(tab.id, tab.url);
  }
}

/**
 * Cifra todos los elementos con AES-256-GCM + AAD y guarda unicamente la instantanea cifrada en storage.local.
 */
async function persistEncryptedVault(
  meta: Omit<EncryptedExtensionVault, "version" | "ciphers">,
  userKey: CryptoKey,
  items: ExtensionCipherEntry[],
): Promise<void> {
  const encCiphers: EncryptedExtensionVault["ciphers"] = [];
  for (const item of items) {
    const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
      userId: meta.userId,
      cipherId: item.id,
    });
    const dataEnc = await encryptJson(
      cipherKey,
      item.data,
      buildCipherAad({ userId: meta.userId, cipherId: item.id, purpose: "cipher-data" }),
    );
    encCiphers.push({
      id: item.id,
      type: item.type,
      favorite: item.favorite,
      keyEnc: wrappedCipherKey,
      dataEnc,
    });
  }

  const record: EncryptedExtensionVault = {
    version: 1,
    ...meta,
    ciphers: encCiphers,
  };
  await browser.storage.local.set({
    [LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT]: record,
    [LOCAL_STORAGE_KEYS.USER_EMAIL]: meta.email,
  });
}

/**
 * Descifra una lista de elementos cifrados recibidos del servidor o de la cache local.
 */
async function decryptCipherList(
  userId: string,
  userKey: CryptoKey,
  rawList: Array<{
    id: string;
    type: ExtensionCipherEntry["type"];
    favorite: boolean;
    deletedAt?: string | null;
    keyEnc: string;
    dataEnc: string;
  }>,
): Promise<ExtensionCipherEntry[]> {
  const out: ExtensionCipherEntry[] = [];
  for (const c of rawList) {
    if (c.deletedAt) continue;
    try {
      const itemKey = await unwrapCipherKey(userKey, c.keyEnc, {
        userId,
        cipherId: c.id,
      });
      const data = await decryptJson<DecryptedCipherData>(
        itemKey,
        c.dataEnc,
        buildCipherAad({ userId, cipherId: c.id, purpose: "cipher-data" }),
      );
      out.push({
        id: c.id,
        type: c.type,
        favorite: c.favorite,
        data,
      });
    } catch {
      // Omitir entradas cifradas con otra clave de organizacion
    }
  }
  return out;
}

/**
 * Persiste una actualizacion de elementos en sesion, cache cifrada local y API remota si esta conectada.
 */
async function saveUpdatedItemsAndPush(
  items: ExtensionCipherEntry[],
  changedEntry?: { entry: ExtensionCipherEntry; isNew: boolean },
): Promise<void> {
  const sess = await browser.storage.session.get([
    SESSION_STORAGE_KEYS.UNLOCKED,
    SESSION_STORAGE_KEYS.USER_KEY_B64,
    SESSION_STORAGE_KEYS.USER_ID,
    SESSION_STORAGE_KEYS.ACCESS_TOKEN,
    SESSION_STORAGE_KEYS.REFRESH_TOKEN,
    SESSION_STORAGE_KEYS.CONNECTED,
  ]);
  const userKeyB64 = sess[SESSION_STORAGE_KEYS.USER_KEY_B64] as string | undefined;
  const userId = sess[SESSION_STORAGE_KEYS.USER_ID] as string | undefined;

  if (sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
    await browser.storage.session.set({ [SESSION_STORAGE_KEYS.ITEMS]: items });
  }

  if (!userKeyB64 || !userId) return;
  const userKey = await importSymmetricKey(base64UrlToBytes(userKeyB64), false);

  const existingVault = await getEncryptedVault();
  if (existingVault && existingVault.userId === userId) {
    await persistEncryptedVault(
      {
        userId: existingVault.userId,
        email: existingVault.email,
        name: existingVault.name,
        kdfParams: existingVault.kdfParams,
        authHashCheck: existingVault.authHashCheck,
        protectedUserKey: existingVault.protectedUserKey,
        publicKey: existingVault.publicKey,
        protectedPrivateKey: existingVault.protectedPrivateKey,
      },
      userKey,
      items,
    );
  }

  // Sincronizar el elemento cifrado con la API remota si hay token activo
  const accessToken = sess[SESSION_STORAGE_KEYS.ACCESS_TOKEN] as string | undefined;
  const refreshToken = sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined;
  if (changedEntry && accessToken && sess[SESSION_STORAGE_KEYS.CONNECTED]) {
    try {
      const settings = await getSettings();
      const client = new KlaveoClient({ baseUrl: settings.serverUrl });
      client.setTokens(accessToken, refreshToken ?? null);

      const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
        userId,
        cipherId: changedEntry.entry.id,
      });
      const dataEnc = await encryptJson(
        cipherKey,
        changedEntry.entry.data,
        buildCipherAad({ userId, cipherId: changedEntry.entry.id, purpose: "cipher-data" }),
      );

      if (changedEntry.isNew) {
        await client.createCipher({
          id: changedEntry.entry.id,
          type: changedEntry.entry.type,
          favorite: changedEntry.entry.favorite,
          keyEnc: wrappedCipherKey,
          dataEnc,
        });
      } else {
        await client.updateCipher(changedEntry.entry.id, {
          keyEnc: wrappedCipherKey,
          dataEnc,
          favorite: changedEntry.entry.favorite,
        });
      }
    } catch {
      // Conservar guardado cifrado local si el servidor no responde
    }
  }
}

/**
 * Solicita al content script el escaneo de codigos QR 2FA en la pestana indicada
 * y guarda las cuentas detectadas cifradas en la boveda real del usuario.
 */
async function captureQrFromTab(tabId: number, tabUrl?: string): Promise<CaptureQrResponse> {
  const sess = await browser.storage.session.get([
    SESSION_STORAGE_KEYS.UNLOCKED,
    SESSION_STORAGE_KEYS.ITEMS,
  ]);
  if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
    return { ok: false, captured: 0, names: [] };
  }

  let scanRes: { uris?: string[] } | undefined;
  try {
    scanRes = (await browser.tabs.sendMessage(tabId, {
      type: "SCAN_PAGE_QR",
    } satisfies ExtensionMessage)) as { uris?: string[] } | undefined;
  } catch {
    return { ok: false, captured: 0, names: [] };
  }

  const uris = scanRes?.uris ?? [];
  if (uris.length === 0) {
    return { ok: true, captured: 0, names: [] };
  }

  const parsedAccounts = uris.flatMap((uri) => {
    try {
      return parseAnyOtpAuthInput(uri);
    } catch {
      return [];
    }
  });

  if (parsedAccounts.length === 0) {
    return { ok: true, captured: 0, names: [] };
  }

  const currentItems = ((sess[SESSION_STORAGE_KEYS.ITEMS] as ExtensionCipherEntry[] | undefined) ?? []).slice();
  const names: string[] = [];

  for (const acc of parsedAccounts) {
    const cleanIssuer = acc.issuer || (tabUrl ? new URL(tabUrl).hostname : "Cuenta 2FA");
    const cleanAccount = acc.label.includes(":") ? acc.label.split(":").slice(1).join(":") : acc.label;
    names.push(cleanIssuer);

    const existingIdx = currentItems.findIndex(
      (it) =>
        it.data.login &&
        ((tabUrl && it.data.login.uris.some((u) => matchUri(u.uri, tabUrl, u.match))) ||
          it.data.name.toLowerCase() === cleanIssuer.toLowerCase()),
    );

    if (existingIdx >= 0 && currentItems[existingIdx]?.data.login) {
      const target = currentItems[existingIdx]!;
      const updatedEntry: ExtensionCipherEntry = {
        ...target,
        data: {
          ...target.data,
          login: {
            ...target.data.login!,
            totpSecret: acc.secret,
          },
        },
      };
      currentItems[existingIdx] = updatedEntry;
      await saveUpdatedItemsAndPush(currentItems, { entry: updatedEntry, isNew: false });
    } else {
      const createdEntry: ExtensionCipherEntry = {
        id: crypto.randomUUID(),
        type: "login",
        favorite: false,
        data: {
          name: cleanIssuer,
          notes: "Codigo 2FA capturado desde QR de la pagina",
          customFields: [],
          login: {
            username: cleanAccount || cleanIssuer,
            password: "",
            totpSecret: acc.secret,
            uris: tabUrl ? [{ uri: tabUrl, match: "domain" }] : [],
          },
        },
      };
      currentItems.unshift(createdEntry);
      await saveUpdatedItemsAndPush(currentItems, { entry: createdEntry, isNew: true });
    }
  }

  return { ok: true, captured: parsedAccounts.length, names };
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    await browser.contextMenus.removeAll();
    browser.contextMenus.create({
      id: "klaveo-fill",
      title: "Rellenar credenciales con Klaveo",
      contexts: ["editable"],
    });
    browser.contextMenus.create({
      id: "klaveo-fill-2fa",
      title: "Rellenar código 2FA con Klaveo",
      contexts: ["editable"],
    });
    browser.contextMenus.create({
      id: "klaveo-generate",
      title: "Generar y copiar contraseña segura",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-capture-qr",
      title: "Capturar código QR 2FA con Klaveo",
      contexts: ["image", "page"],
    });
  });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === LOCK_ALARM_NAME) {
      await lockVaultNow();
    }
  });

  // Actualizar el contador del icono al cambiar de pestana o navegar
  browser.tabs.onActivated.addListener(async ({ tabId }) => {
    try {
      const tab = await browser.tabs.get(tabId);
      await updateBadgeForTab(tabId, tab.url);
    } catch {
      // Pestana cerrada antes de consultar
    }
  });

  browser.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.url || changeInfo.status === "complete") {
      await updateBadgeForTab(tabId, tab.url);
    }
  });

  browser.idle.onStateChanged.addListener(async (state) => {
    if (state === "locked") {
      const settings = await getSettings();
      if (settings.lockOnSystemSuspend) {
        await lockVaultNow();
      }
    }
  });

  // Comandos nativos de teclado MV3 (Ctrl+Shift+L autorrelleno, Ctrl+Shift+9 codigo 2FA)
  browser.commands.onCommand.addListener(async (command) => {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) return;

    const sess = await browser.storage.session.get([
      SESSION_STORAGE_KEYS.UNLOCKED,
      SESSION_STORAGE_KEYS.ITEMS,
    ]);
    if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
      await browser.tabs
        .sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo para usar los atajos de autorrelleno.",
        } satisfies ExtensionMessage)
        .catch(() => undefined);
      return;
    }

    const settings = await getSettings();
    const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
    const match = items.find((it) =>
      it.data.login?.uris.some((u) => matchUri(u.uri, tab.url!, u.match ?? settings.defaultUriMatch)),
    );
    if (!match?.data.login) {
      await browser.tabs
        .sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "No hay credenciales coincidentes para este sitio.",
        } satisfies ExtensionMessage)
        .catch(() => undefined);
      return;
    }

    if (command === "klaveo-fill-2fa") {
      if (!match.data.login.totpSecret) {
        await browser.tabs
          .sendMessage(tab.id, {
            type: "SHOW_TOAST",
            message: "Esta cuenta no tiene secreto 2FA configurado.",
          } satisfies ExtensionMessage)
          .catch(() => undefined);
        return;
      }
      const { code } = await generateTotp({ secret: match.data.login.totpSecret });
      await browser.tabs
        .sendMessage(tab.id, { type: "FILL_TOTP_ONLY", code } satisfies ExtensionMessage)
        .catch(() => undefined);
      await scheduleAutoLock();
      return;
    }

    if (command === "klaveo-autofill") {
      const totp = match.data.login.totpSecret
        ? (await generateTotp({ secret: match.data.login.totpSecret })).code
        : undefined;
      await browser.tabs
        .sendMessage(tab.id, {
          type: "FILL_CREDENTIALS",
          username: match.data.login.username,
          password: match.data.login.password,
          totp,
        } satisfies ExtensionMessage)
        .catch(() => undefined);
      await scheduleAutoLock();
    }
  });

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id || !tab.url) return;

    if (info.menuItemId === "klaveo-capture-qr") {
      const sess = await browser.storage.session.get(SESSION_STORAGE_KEYS.UNLOCKED);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await browser.tabs.sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde la barra para guardar códigos QR 2FA.",
        } satisfies ExtensionMessage);
        return;
      }
      const res = await captureQrFromTab(tab.id, tab.url);
      await browser.tabs.sendMessage(tab.id, {
        type: "SHOW_TOAST",
        message:
          res.captured > 0
            ? `Código QR 2FA capturado (${res.names.join(", ")}) y guardado en Klaveo.`
            : "No se encontró ningún código QR 2FA visible en esta página.",
      } satisfies ExtensionMessage);
      return;
    }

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
      } satisfies ExtensionMessage);
      return;
    }

    if (info.menuItemId === "klaveo-fill" || info.menuItemId === "klaveo-fill-2fa") {
      const sess = await browser.storage.session.get([
        SESSION_STORAGE_KEYS.UNLOCKED,
        SESSION_STORAGE_KEYS.ITEMS,
      ]);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await browser.tabs.sendMessage(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde el icono de la barra para rellenar.",
        } satisfies ExtensionMessage);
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
        } satisfies ExtensionMessage);
        return;
      }
      if (info.menuItemId === "klaveo-fill-2fa") {
        if (!match.data.login.totpSecret) {
          await browser.tabs.sendMessage(tab.id, {
            type: "SHOW_TOAST",
            message: "Esta cuenta no tiene un código 2FA asociado.",
          } satisfies ExtensionMessage);
          return;
        }
        const { code } = await generateTotp({ secret: match.data.login.totpSecret });
        await browser.tabs.sendMessage(tab.id, {
          type: "FILL_TOTP_ONLY",
          code,
        } satisfies ExtensionMessage);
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
      } satisfies ExtensionMessage);
    }
  });

  browser.runtime.onMessage.addListener((rawMsg: unknown, _sender, sendResponse) => {
    const message = rawMsg as ExtensionMessage;
    (async () => {
      if (message.type === "GET_STATUS") {
        const [sess, vault, settings] = await Promise.all([
          browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
            SESSION_STORAGE_KEYS.CONNECTED,
          ]),
          getEncryptedVault(),
          getSettings(),
        ]);
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        sendResponse({
          unlocked: Boolean(sess[SESSION_STORAGE_KEYS.UNLOCKED]),
          hasAccount: Boolean(vault),
          email: vault?.email ?? "",
          itemCount: items.length,
          serverUrl: settings.serverUrl,
          connected: Boolean(sess[SESSION_STORAGE_KEYS.CONNECTED]),
        });
        return;
      }

      if (message.type === "REGISTER_VAULT") {
        try {
          const settings = await getSettings();
          const serverUrl = (message.serverUrl?.trim() || settings.serverUrl).replace(/\/+$/, "");
          if (serverUrl !== settings.serverUrl) {
            await browser.storage.local.set({
              [LOCAL_STORAGE_KEYS.SETTINGS]: migrateExtensionSettings({ ...settings, serverUrl }),
            });
          }

          const kdfParams = createKdfParams({ memoryKiB: 32768, iterations: 3, parallelism: 2 });
          const { authHash, protectionKey } = await deriveMasterKeys(
            message.masterPassword,
            base64UrlToBytes(kdfParams.salt),
            kdfParams,
          );

          let userId: string = crypto.randomUUID();
          const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey, userId);
          const rawUserKeyBytes = await decryptBytes(
            protectionKey,
            protectedUserKey,
            buildCipherAad({ userId, purpose: "user-key" }),
          );
          const rsa = await generateUserRsaKeyPair(userKey, userId, 2048);

          let accessToken: string | null = null;
          let refreshToken: string | null = null;
          let connected = false;

          try {
            const client = new KlaveoClient({ baseUrl: serverUrl });
            const res = await client.register({
              email: message.email.trim().toLowerCase(),
              name: message.name.trim(),
              authHash,
              kdfParams,
              protectedUserKey,
              publicKey: rsa.publicKeySpki,
              protectedPrivateKey: rsa.protectedPrivateKey,
              deviceName: "Extensión Klaveo",
              deviceType: "extension_chrome",
            });
            userId = res.user.id;
            accessToken = res.accessToken;
            refreshToken = res.refreshToken ?? null;
            connected = true;
          } catch (apiErr) {
            const errInfo = apiErr as { statusCode?: number; message?: string };
            if (typeof errInfo?.statusCode === "number" && errInfo.statusCode < 500) {
              sendResponse({
                ok: false,
                error: errInfo.message || "No se pudo crear la cuenta.",
              } satisfies AuthActionResponse);
              return;
            }
          }

          const cleanEmail = message.email.trim().toLowerCase();
          await persistEncryptedVault(
            {
              userId,
              email: cleanEmail,
              name: message.name.trim() || cleanEmail.split("@")[0]!,
              kdfParams,
              authHashCheck: authHash,
              protectedUserKey,
              publicKey: rsa.publicKeySpki,
              protectedPrivateKey: rsa.protectedPrivateKey,
            },
            userKey,
            [],
          );

          await browser.storage.session.set({
            [SESSION_STORAGE_KEYS.UNLOCKED]: true,
            [SESSION_STORAGE_KEYS.ITEMS]: [],
            [SESSION_STORAGE_KEYS.USER_KEY_B64]: bytesToBase64Url(rawUserKeyBytes),
            [SESSION_STORAGE_KEYS.USER_ID]: userId,
            [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: accessToken,
            [SESSION_STORAGE_KEYS.REFRESH_TOKEN]: refreshToken,
            [SESSION_STORAGE_KEYS.CONNECTED]: connected,
          });
          await scheduleAutoLock();
          await refreshActiveTabBadge();

          sendResponse({
            ok: true,
            unlocked: true,
            count: 0,
            connected,
          } satisfies AuthActionResponse);
        } catch (err) {
          sendResponse({
            ok: false,
            error: (err as Error).message || "Error al crear la bóveda.",
          } satisfies AuthActionResponse);
        }
        return;
      }

      if (message.type === "LOGIN_OR_UNLOCK") {
        try {
          const settings = await getSettings();
          const serverUrl = (message.serverUrl?.trim() || settings.serverUrl).replace(/\/+$/, "");
          if (serverUrl !== settings.serverUrl) {
            await browser.storage.local.set({
              [LOCAL_STORAGE_KEYS.SETTINGS]: migrateExtensionSettings({ ...settings, serverUrl }),
            });
          }

          const cleanEmail = message.email.trim().toLowerCase();
          const cachedVault = await getEncryptedVault();

          // 1. Intentar autenticacion y sincronizacion en vivo contra la API Klaveo
          try {
            const client = new KlaveoClient({ baseUrl: serverUrl });
            const pre = await client.prelogin(cleanEmail);
            const { authHash, protectionKey } = await deriveMasterKeys(
              message.masterPassword,
              base64UrlToBytes(pre.kdfParams.salt),
              pre.kdfParams,
            );
            const loginRes = await client.login({
              email: cleanEmail,
              authHash,
              twoFactorCode: message.twoFactorCode,
              twoFactorMethod: message.twoFactorCode ? "totp" : undefined,
              deviceName: "Extensión Klaveo",
              deviceType: "extension_chrome",
            });

            const rawUserKeyBytes = await decryptBytes(
              protectionKey,
              loginRes.user.protectedUserKey,
              buildCipherAad({ userId: loginRes.user.id, purpose: "user-key" }),
            ).catch(() => decryptBytes(protectionKey, loginRes.user.protectedUserKey));
            const userKey = await importSymmetricKey(rawUserKeyBytes, false);

            const synced = await client.sync();
            const items = await decryptCipherList(loginRes.user.id, userKey, synced.ciphers);

            await persistEncryptedVault(
              {
                userId: loginRes.user.id,
                email: loginRes.user.email,
                name: loginRes.user.name ?? loginRes.user.email.split("@")[0]!,
                kdfParams: loginRes.user.kdfParams,
                authHashCheck: authHash,
                protectedUserKey: loginRes.user.protectedUserKey,
                publicKey: loginRes.user.publicKey,
                protectedPrivateKey: loginRes.user.protectedPrivateKey,
              },
              userKey,
              items,
            );

            await browser.storage.session.set({
              [SESSION_STORAGE_KEYS.UNLOCKED]: true,
              [SESSION_STORAGE_KEYS.ITEMS]: items,
              [SESSION_STORAGE_KEYS.USER_KEY_B64]: bytesToBase64Url(rawUserKeyBytes),
              [SESSION_STORAGE_KEYS.USER_ID]: loginRes.user.id,
              [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: loginRes.accessToken,
              [SESSION_STORAGE_KEYS.REFRESH_TOKEN]: loginRes.refreshToken ?? null,
              [SESSION_STORAGE_KEYS.CONNECTED]: true,
            });
            await scheduleAutoLock();
            await refreshActiveTabBadge();

            sendResponse({
              ok: true,
              unlocked: true,
              count: items.length,
              connected: true,
            } satisfies AuthActionResponse);
            return;
          } catch (apiErr) {
            const errObj = apiErr as { statusCode?: number; code?: string; message?: string };
            if (errObj.code === "AUTH_2FA_REQUIRED") {
              sendResponse({
                ok: false,
                requires2fa: true,
                error: errObj.message || "Se requiere código 2FA.",
              } satisfies AuthActionResponse);
              return;
            }
            if (errObj.statusCode && errObj.statusCode < 500) {
              // Si el servidor respondio 401/403 pero existe copia local offline del mismo usuario, permitir solo si coincide hash local
              if (!cachedVault || cachedVault.email.toLowerCase() !== cleanEmail) {
                sendResponse({
                  ok: false,
                  error: errObj.message || "Credenciales incorrectas.",
                } satisfies AuthActionResponse);
                return;
              }
            }
          }

          // 2. Desbloqueo offline sobre la boveda cifrada local real
          if (!cachedVault || cachedVault.email.toLowerCase() !== cleanEmail) {
            sendResponse({
              ok: false,
              error: "No existe una cuenta con ese correo. Crea una cuenta nueva o revisa la URL del servidor.",
            } satisfies AuthActionResponse);
            return;
          }

          const { authHash, protectionKey } = await deriveMasterKeys(
            message.masterPassword,
            base64UrlToBytes(cachedVault.kdfParams.salt),
            cachedVault.kdfParams,
          );
          if (authHash !== cachedVault.authHashCheck) {
            sendResponse({
              ok: false,
              error: "La contraseña maestra no es correcta.",
            } satisfies AuthActionResponse);
            return;
          }

          const rawUserKeyBytes = await decryptBytes(
            protectionKey,
            cachedVault.protectedUserKey,
            buildCipherAad({ userId: cachedVault.userId, purpose: "user-key" }),
          ).catch(() => decryptBytes(protectionKey, cachedVault.protectedUserKey));
          const userKey = await importSymmetricKey(rawUserKeyBytes, false);

          const items = await decryptCipherList(cachedVault.userId, userKey, cachedVault.ciphers);

          await browser.storage.session.set({
            [SESSION_STORAGE_KEYS.UNLOCKED]: true,
            [SESSION_STORAGE_KEYS.ITEMS]: items,
            [SESSION_STORAGE_KEYS.USER_KEY_B64]: bytesToBase64Url(rawUserKeyBytes),
            [SESSION_STORAGE_KEYS.USER_ID]: cachedVault.userId,
            [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: null,
            [SESSION_STORAGE_KEYS.REFRESH_TOKEN]: null,
            [SESSION_STORAGE_KEYS.CONNECTED]: false,
          });
          await scheduleAutoLock();
          await refreshActiveTabBadge();

          sendResponse({
            ok: true,
            unlocked: true,
            count: items.length,
            connected: false,
          } satisfies AuthActionResponse);
        } catch (err) {
          sendResponse({
            ok: false,
            error: (err as Error).message || "No se pudo desbloquear la bóveda.",
          } satisfies AuthActionResponse);
        }
        return;
      }

      if (message.type === "SYNC_VAULT") {
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.USER_KEY_B64,
          SESSION_STORAGE_KEYS.USER_ID,
          SESSION_STORAGE_KEYS.ACCESS_TOKEN,
          SESSION_STORAGE_KEYS.REFRESH_TOKEN,
        ]);
        const accessToken = sess[SESSION_STORAGE_KEYS.ACCESS_TOKEN] as string | undefined;
        const userKeyB64 = sess[SESSION_STORAGE_KEYS.USER_KEY_B64] as string | undefined;
        const userId = sess[SESSION_STORAGE_KEYS.USER_ID] as string | undefined;

        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED] || !accessToken || !userKeyB64 || !userId) {
          sendResponse({ ok: false, count: 0 });
          return;
        }
        try {
          const settings = await getSettings();
          const client = new KlaveoClient({ baseUrl: settings.serverUrl });
          client.setTokens(accessToken, (sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined) ?? null);
          const synced = await client.sync();
          const userKey = await importSymmetricKey(base64UrlToBytes(userKeyB64), false);
          const items = await decryptCipherList(userId, userKey, synced.ciphers);
          await saveUpdatedItemsAndPush(items);
          sendResponse({ ok: true, count: items.length });
        } catch {
          sendResponse({ ok: false, count: 0 });
        }
        return;
      }

      if (message.type === "LOCK_VAULT") {
        await lockVaultNow();
        sendResponse({ unlocked: false });
        return;
      }

      if (message.type === "SIGN_OUT") {
        await lockVaultNow();
        await browser.storage.local.remove([
          LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT,
          LOCAL_STORAGE_KEYS.USER_EMAIL,
        ]);
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "CREATE_ENTRY") {
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.ITEMS,
        ]);
        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
          sendResponse({ ok: false });
          return;
        }
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        let cleanTotp: string | undefined;
        if (message.totpSecret?.trim()) {
          try {
            const parsed = parseAnyOtpAuthInput(message.totpSecret.trim());
            cleanTotp = parsed[0]?.secret || message.totpSecret.replace(/\s+/g, "").toUpperCase();
          } catch {
            cleanTotp = message.totpSecret.replace(/\s+/g, "").toUpperCase();
          }
        }
        const cleanUrl = message.url?.trim();
        const entry: ExtensionCipherEntry = {
          id: crypto.randomUUID(),
          type: "login",
          favorite: false,
          data: {
            name: message.name.trim(),
            notes: "",
            customFields: [],
            login: {
              username: message.username.trim(),
              password: message.password,
              totpSecret: cleanTotp,
              uris: cleanUrl ? [{ uri: cleanUrl, match: "domain" }] : [],
            },
          },
        };
        const updated = [entry, ...items];
        await saveUpdatedItemsAndPush(updated, { entry, isNew: true });
        await refreshActiveTabBadge();
        sendResponse({ ok: true, id: entry.id });
        return;
      }

      if (message.type === "DELETE_ENTRY") {
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.ITEMS,
          SESSION_STORAGE_KEYS.ACCESS_TOKEN,
          SESSION_STORAGE_KEYS.REFRESH_TOKEN,
          SESSION_STORAGE_KEYS.CONNECTED,
        ]);
        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
          sendResponse({ ok: false });
          return;
        }
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        const updated = items.filter((i) => i.id !== message.entryId);
        await saveUpdatedItemsAndPush(updated);

        const accessToken = sess[SESSION_STORAGE_KEYS.ACCESS_TOKEN] as string | undefined;
        if (accessToken && sess[SESSION_STORAGE_KEYS.CONNECTED]) {
          try {
            const settings = await getSettings();
            const client = new KlaveoClient({ baseUrl: settings.serverUrl });
            client.setTokens(
              accessToken,
              (sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined) ?? null,
            );
            await client.deleteCipher(message.entryId, false);
          } catch {
            // Ignorar fallo transitorio de red
          }
        }
        await refreshActiveTabBadge();
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "GET_INLINE_MATCHES") {
        const settings = await getSettings();
        if (!settings.showInlineFieldMenu) {
          sendResponse({ unlocked: false, enabled: false, matches: [] satisfies InlineMatchSummary[] });
          return;
        }
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.ITEMS,
        ]);
        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
          sendResponse({ unlocked: false, enabled: true, matches: [] satisfies InlineMatchSummary[] });
          return;
        }
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        const matches: InlineMatchSummary[] = items
          .filter((it) =>
            it.data.login?.uris.some((u) =>
              matchUri(u.uri, message.url, u.match ?? settings.defaultUriMatch),
            ),
          )
          .map((it) => ({
            id: it.id,
            name: it.data.name,
            username: it.data.login?.username ?? "",
            hasTotp: Boolean(it.data.login?.totpSecret),
          }));
        sendResponse({ unlocked: true, enabled: true, matches });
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
          } satisfies ExtensionMessage);
          await scheduleAutoLock();
          sendResponse({ ok: true, totpCopied: Boolean(totp) });
          return;
        }
        sendResponse({ ok: false });
        return;
      }

      if (message.type === "FILL_ACTIVE_TAB_TOTP") {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        const sess = await browser.storage.session.get(SESSION_STORAGE_KEYS.ITEMS);
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
        const entry = items.find((i) => i.id === message.entryId);
        if (tab?.id && entry?.data.login?.totpSecret) {
          const { code } = await generateTotp({ secret: entry.data.login.totpSecret });
          try {
            const res = (await browser.tabs.sendMessage(tab.id, {
              type: "FILL_TOTP_ONLY",
              code,
            } satisfies ExtensionMessage)) as { filled?: boolean } | undefined;
            await scheduleAutoLock();
            sendResponse({ ok: true, filled: Boolean(res?.filled), code });
            return;
          } catch {
            sendResponse({ ok: false, filled: false, code });
            return;
          }
        }
        sendResponse({ ok: false, filled: false });
        return;
      }

      if (message.type === "CAPTURE_PAGE_QR") {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) {
          sendResponse({ ok: false, captured: 0, names: [] } satisfies CaptureQrResponse);
          return;
        }
        const res = await captureQrFromTab(tab.id, tab.url);
        await scheduleAutoLock();
        sendResponse(res);
        return;
      }

      if (message.type === "SAVE_DETECTED_LOGIN") {
        const sess = await browser.storage.session.get([
          SESSION_STORAGE_KEYS.UNLOCKED,
          SESSION_STORAGE_KEYS.ITEMS,
        ]);
        if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
          sendResponse({ saved: false });
          return;
        }
        const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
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
        await saveUpdatedItemsAndPush(updated, { entry: next, isNew: true });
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
