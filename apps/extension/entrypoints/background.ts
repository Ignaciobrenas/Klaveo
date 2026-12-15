// Service worker / background zero-knowledge MV3 sin estado efimero en memoria
// Cifrado real AES-256-GCM + AAD, rotacion persistente de tokens, cola offline, PIN cifrado y sync API
import {
  base64UrlToBytes,
  buildCipherAad,
  bytesToBase64Url,
  constantTimeEqual,
  createCipherKey,
  createKdfParams,
  decryptBytes,
  decryptJson,
  deriveMasterKeys,
  encryptJsonPadded,
  generatePassphrase,
  generatePassword,
  generateProtectedUserKey,
  generateTotp,
  generateUserRsaKeyPair,
  importSymmetricKey,
  type KdfParams,
  parseAnyOtpAuthInput,
  RSA_DEFAULT_MODULUS_BITS,
  unwrapCipherKey,
  utf8ToBytes,
  zeroize,
} from "@klaveo/crypto";
import { KlaveoClient } from "@klaveo/sdk";
import {
  type DecryptedCipherData,
  isInsecureUrl,
  matchUri,
  migrateExtensionSettings,
} from "@klaveo/shared";
import {
  type AuthActionResponse,
  type CaptureQrResponse,
  type ExtensionCipherEntry,
  type ExtensionMessage,
  type ExtensionStatusResponse,
  type FillActionResponse,
  type InlineMatchSummary,
  LOCAL_STORAGE_KEYS,
  type PendingSaveCandidate,
  SESSION_STORAGE_KEYS,
  type TestConnectionResponse,
} from "../lib/messages";
import {
  isUrlExcluded,
  normalizeExcludedDomain,
  sortEntriesByUsage,
} from "../lib/domain-utils";
import {
  type EncryptedPinRecord,
  PIN_MAX_ATTEMPTS,
  unwrapUserKeyWithPin,
  validatePinFormat,
  wrapUserKeyWithPin,
} from "../lib/pin";

const LOCK_ALARM_NAME = "klaveo-auto-lock";
const PENDING_SAVE_TTL_MS = 45_000;

interface EncryptedExtensionVault {
  version: 1 | 2;
  userId: string;
  email: string;
  name: string;
  kdfParams: KdfParams;
  /** Verificador local HKDF independiente (v2 nunca almacena el authHash del servidor en disco) */
  localVerifier?: string;
  /** Campo heredado v1 mantenido solo para compatibilidad de lectura */
  authHashCheck?: string;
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

interface PendingSyncOp {
  id: string;
  op: "create" | "update" | "delete";
}

type TabCycleState = Record<string, { url: string; index: number }>;

async function getSettings() {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.SETTINGS);
  try {
    return migrateExtensionSettings(stored[LOCAL_STORAGE_KEYS.SETTINGS]);
  } catch {
    return migrateExtensionSettings({});
  }
}

async function getEncryptedVault(): Promise<EncryptedExtensionVault | null> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT);
  const raw = stored[LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT] as EncryptedExtensionVault | undefined;
  return raw && (raw.version === 1 || raw.version === 2) ? raw : null;
}

async function getPinRecord(): Promise<EncryptedPinRecord | null> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.PIN_RECORD);
  const raw = stored[LOCAL_STORAGE_KEYS.PIN_RECORD] as EncryptedPinRecord | undefined;
  return raw && raw.version === 1 && raw.ciphertextB64 ? raw : null;
}

async function getPendingSyncOps(): Promise<PendingSyncOp[]> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.PENDING_SYNC_OPS);
  const raw = stored[LOCAL_STORAGE_KEYS.PENDING_SYNC_OPS];
  return Array.isArray(raw) ? (raw as PendingSyncOp[]) : [];
}

async function getExcludedDomains(): Promise<string[]> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.NEVER_SAVE_DOMAINS);
  const raw = stored[LOCAL_STORAGE_KEYS.NEVER_SAVE_DOMAINS];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

async function getLastUsedMap(): Promise<Record<string, number>> {
  const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.LAST_USED_MAP);
  const raw = stored[LOCAL_STORAGE_KEYS.LAST_USED_MAP];
  return raw && typeof raw === "object" ? (raw as Record<string, number>) : {};
}

async function recordEntryUsed(entryId: string): Promise<void> {
  try {
    const map = await getLastUsedMap();
    map[entryId] = Date.now();
    await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.LAST_USED_MAP]: map });
  } catch {
    // No interrumpir autorrelleno por fallo de metrica local
  }
}

async function savePendingSyncOps(ops: PendingSyncOp[]): Promise<void> {
  await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.PENDING_SYNC_OPS]: ops });
}

async function enqueuePendingSyncOp(nextOp: PendingSyncOp): Promise<void> {
  const ops = await getPendingSyncOps();
  const idx = ops.findIndex((o) => o.id === nextOp.id);
  if (idx === -1) {
    ops.push(nextOp);
  } else {
    const prev = ops[idx]!;
    if (prev.op === "create" && nextOp.op === "update") {
      ops[idx] = { id: nextOp.id, op: "create" };
    } else if (prev.op === "create" && nextOp.op === "delete") {
      ops.splice(idx, 1);
    } else {
      ops[idx] = nextOp;
    }
  }
  await savePendingSyncOps(ops);
}

async function dequeuePendingSyncOp(id: string): Promise<void> {
  const ops = await getPendingSyncOps();
  const next = ops.filter((o) => o.id !== id);
  if (next.length !== ops.length) {
    await savePendingSyncOps(next);
  }
}

/**
 * Crea un cliente SDK que persiste automaticamente tokens rotados en storage.session
 * para evitar revocaciones por deteccion de reutilizacion de refresh tokens.
 */
function createSessionKlaveoClient(
  serverUrl: string,
  accessToken: string | null,
  refreshToken: string | null,
): KlaveoClient {
  const client = new KlaveoClient({
    baseUrl: serverUrl,
    onTokensUpdated: ({ accessToken: nextAccess, refreshToken: nextRefresh }) => {
      const patch: Record<string, unknown> = {
        [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: nextAccess,
      };
      if (nextRefresh !== undefined) {
        patch[SESSION_STORAGE_KEYS.REFRESH_TOKEN] = nextRefresh;
      }
      void browser.storage.session.set(patch).catch(() => undefined);
    },
  });
  client.setTokens(accessToken, refreshToken);
  return client;
}

/**
 * Obtiene la pestana web activa real (compatible tanto con popup normal como con ventana popout).
 */
async function getActiveWebTab(): Promise<Awaited<ReturnType<typeof browser.tabs.query>>[number] | null> {
  const [current] = await browser.tabs.query({ active: true, currentWindow: true });
  if (
    current?.id &&
    current.url &&
    !current.url.startsWith("chrome-extension://") &&
    !current.url.startsWith("moz-extension://")
  ) {
    return current;
  }

  // En modo ventana popout, buscar la ventana normal enfocada mas reciente
  try {
    const normalWindows = await browser.windows.getAll({
      populate: true,
      windowTypes: ["normal"],
    });
    const focused = normalWindows.find((w) => w.focused) ?? normalWindows[0];
    const activeInNormal = focused?.tabs?.find((t) => t.active && t.id);
    if (activeInNormal) return activeInNormal;

    for (const win of normalWindows) {
      const candidate = win.tabs?.find(
        (t) =>
          t.active &&
          t.id &&
          t.url &&
          (t.url.startsWith("http://") || t.url.startsWith("https://")),
      );
      if (candidate) return candidate;
    }
  } catch {
    // Fallback si windows.getAll no esta disponible en algun entorno
  }

  return current ?? null;
}

/**
 * Envia un mensaje a una pestana manejando de forma segura paginas restringidas o sin content script.
 */
async function sendToTab<T = unknown>(
  tabId: number,
  message: ExtensionMessage,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const data = (await browser.tabs.sendMessage(tabId, message)) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: "No se pudo conectar con esta pestaña. Recarga la página o abre un sitio web válido.",
    };
  }
}

function detectCardBrand(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, "");
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^3[47]/.test(digits)) return "Amex";
  if (/^6(?:011|5)/.test(digits)) return "Discover";
  return "Card";
}

function normalizeTotpInput(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = parseAnyOtpAuthInput(raw.trim());
    return parsed[0]?.secret || raw.replace(/\s+/g, "").toUpperCase();
  } catch {
    return raw.replace(/\s+/g, "").toUpperCase();
  }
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
  await browser.alarms.clear(LOCK_ALARM_NAME);
  await browser.storage.session.set({
    [SESSION_STORAGE_KEYS.UNLOCKED]: false,
    [SESSION_STORAGE_KEYS.ITEMS]: [],
    [SESSION_STORAGE_KEYS.USER_KEY_B64]: null,
    [SESSION_STORAGE_KEYS.USER_ID]: null,
    [SESSION_STORAGE_KEYS.ACCESS_TOKEN]: null,
    [SESSION_STORAGE_KEYS.REFRESH_TOKEN]: null,
    [SESSION_STORAGE_KEYS.CONNECTED]: false,
    [SESSION_STORAGE_KEYS.TAB_CYCLE_STATE]: {},
    [SESSION_STORAGE_KEYS.PENDING_SAVE]: null,
  });
  await browser.action.setBadgeText({ text: "" }).catch(() => undefined);
}

async function performSignOut(): Promise<void> {
  const sess = await browser.storage.session.get([
    SESSION_STORAGE_KEYS.ACCESS_TOKEN,
    SESSION_STORAGE_KEYS.REFRESH_TOKEN,
    SESSION_STORAGE_KEYS.CONNECTED,
  ]);
  const accessToken = sess[SESSION_STORAGE_KEYS.ACCESS_TOKEN] as string | undefined;
  const refreshToken = sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined;
  if (accessToken && sess[SESSION_STORAGE_KEYS.CONNECTED]) {
    try {
      const settings = await getSettings();
      const client = createSessionKlaveoClient(settings.serverUrl, accessToken, refreshToken ?? null);
      await client.logout();
    } catch {
      // Continuar limpieza local incluso si el servidor no responde
    }
  }
  await lockVaultNow();
  await browser.storage.local.remove([
    LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT,
    LOCAL_STORAGE_KEYS.USER_EMAIL,
    LOCAL_STORAGE_KEYS.PIN_RECORD,
    LOCAL_STORAGE_KEYS.PENDING_SYNC_OPS,
  ]);
}

async function executeTimeoutAction(): Promise<void> {
  const settings = await getSettings();
  if (settings.timeoutAction === "logout") {
    await performSignOut();
  } else {
    await lockVaultNow();
  }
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
  const tab = await getActiveWebTab();
  if (tab?.id) {
    await updateBadgeForTab(tab.id, tab.url);
  }
}

async function getNextCycleIndex(tabId: number, url: string, total: number): Promise<number> {
  const stored = await browser.storage.session.get(SESSION_STORAGE_KEYS.TAB_CYCLE_STATE);
  const map = { ...((stored[SESSION_STORAGE_KEYS.TAB_CYCLE_STATE] as TabCycleState | undefined) ?? {}) };
  const key = String(tabId);
  const prev = map[key];
  const nextIdx = prev && prev.url === url ? (prev.index + 1) % total : 0;
  map[key] = { url, index: nextIdx };
  await browser.storage.session.set({ [SESSION_STORAGE_KEYS.TAB_CYCLE_STATE]: map });
  return nextIdx;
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
    const dataEnc = await encryptJsonPadded(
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
    version: 2,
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
 * Sube un unico elemento cifrado a la API remota.
 */
async function pushSingleCipherToRemote(
  client: KlaveoClient,
  userId: string,
  userKey: CryptoKey,
  entry: ExtensionCipherEntry,
  isNew: boolean,
): Promise<void> {
  const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
    userId,
    cipherId: entry.id,
  });
  const dataEnc = await encryptJsonPadded(
    cipherKey,
    entry.data,
    buildCipherAad({ userId, cipherId: entry.id, purpose: "cipher-data" }),
  );
  if (isNew) {
    await client.createCipher({
      id: entry.id,
      type: entry.type,
      favorite: entry.favorite,
      keyEnc: wrappedCipherKey,
      dataEnc,
    });
  } else {
    await client.updateCipher(entry.id, {
      keyEnc: wrappedCipherKey,
      dataEnc,
      favorite: entry.favorite,
    });
  }
}

/**
 * Persiste una actualizacion de elementos en sesion, cache cifrada local y API remota (o cola offline).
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
        localVerifier: existingVault.localVerifier,
        authHashCheck: existingVault.authHashCheck,
        protectedUserKey: existingVault.protectedUserKey,
        publicKey: existingVault.publicKey,
        protectedPrivateKey: existingVault.protectedPrivateKey,
      },
      userKey,
      items,
    );
  }

  // Sincronizar el elemento cifrado con la API remota si hay token activo; en caso contrario encolar
  if (changedEntry) {
    const accessToken = sess[SESSION_STORAGE_KEYS.ACCESS_TOKEN] as string | undefined;
    const refreshToken = sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined;
    if (accessToken && sess[SESSION_STORAGE_KEYS.CONNECTED]) {
      try {
        const settings = await getSettings();
        const client = createSessionKlaveoClient(settings.serverUrl, accessToken, refreshToken ?? null);
        await pushSingleCipherToRemote(client, userId, userKey, changedEntry.entry, changedEntry.isNew);
        await dequeuePendingSyncOp(changedEntry.entry.id);
      } catch {
        await enqueuePendingSyncOp({
          id: changedEntry.entry.id,
          op: changedEntry.isNew ? "create" : "update",
        });
      }
    } else {
      await enqueuePendingSyncOp({
        id: changedEntry.entry.id,
        op: changedEntry.isNew ? "create" : "update",
      });
    }
  }
}

/**
 * Envia operaciones pendientes offline al servidor antes de descargar cambios remotos.
 */
async function flushPendingSyncOps(
  client: KlaveoClient,
  userId: string,
  userKey: CryptoKey,
  localItems: ExtensionCipherEntry[],
): Promise<void> {
  const ops = await getPendingSyncOps();
  if (ops.length === 0) return;

  const remaining: PendingSyncOp[] = [];
  for (const op of ops) {
    try {
      if (op.op === "delete") {
        await client.deleteCipher(op.id, false);
      } else {
        const entry = localItems.find((i) => i.id === op.id);
        if (entry) {
          try {
            await pushSingleCipherToRemote(client, userId, userKey, entry, op.op === "create");
          } catch (pushErr) {
            const errObj = pushErr as { statusCode?: number };
            if (op.op === "update" && errObj.statusCode === 404) {
              await pushSingleCipherToRemote(client, userId, userKey, entry, true);
            } else {
              throw pushErr;
            }
          }
        }
      }
    } catch {
      remaining.push(op);
    }
  }
  await savePendingSyncOps(remaining);
}

/**
 * Importa URIs otpauth:// o otpauth-migration:// en la boveda cifrada del usuario.
 */
async function importOtpUrisToVault(uris: string[], sourceUrl?: string): Promise<CaptureQrResponse> {
  const sess = await browser.storage.session.get([
    SESSION_STORAGE_KEYS.UNLOCKED,
    SESSION_STORAGE_KEYS.ITEMS,
  ]);
  if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
    return { ok: false, captured: 0, names: [] };
  }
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
    let fallbackHost = "Cuenta 2FA";
    if (sourceUrl) {
      try {
        fallbackHost = new URL(sourceUrl).hostname.replace(/^www\./, "");
      } catch {
        fallbackHost = "Cuenta 2FA";
      }
    }
    const cleanIssuer = acc.issuer || fallbackHost;
    const cleanAccount = acc.label.includes(":") ? acc.label.split(":").slice(1).join(":") : acc.label;
    names.push(cleanIssuer);

    const existingIdx = currentItems.findIndex(
      (it) =>
        it.data.login &&
        ((sourceUrl && it.data.login.uris.some((u) => matchUri(u.uri, sourceUrl, u.match))) ||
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
          notes: "Código 2FA capturado desde QR en Klaveo",
          customFields: [],
          login: {
            username: cleanAccount || cleanIssuer,
            password: "",
            totpSecret: acc.secret,
            uris: sourceUrl ? [{ uri: sourceUrl, match: "domain" }] : [],
          },
        },
      };
      currentItems.unshift(createdEntry);
      await saveUpdatedItemsAndPush(currentItems, { entry: createdEntry, isNew: true });
    }
  }

  await refreshActiveTabBadge();
  return { ok: true, captured: parsedAccounts.length, names };
}

/**
 * Solicita al content script el escaneo de codigos QR 2FA en la pestana indicada
 * y guarda las cuentas detectadas cifradas en la boveda real del usuario.
 */
async function captureQrFromTab(tabId: number, tabUrl?: string): Promise<CaptureQrResponse> {
  const sess = await browser.storage.session.get(SESSION_STORAGE_KEYS.UNLOCKED);
  if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
    return { ok: false, captured: 0, names: [] };
  }

  const scanAttempt = await sendToTab<{ uris?: string[] }>(tabId, {
    type: "SCAN_PAGE_QR",
  });
  if (!scanAttempt.ok) {
    return { ok: false, captured: 0, names: [] };
  }

  return importOtpUrisToVault(scanAttempt.data?.uris ?? [], tabUrl);
}

async function generateAndRecordPassword(): Promise<string> {
  const settings = await getSettings();
  const g = settings.generator;
  const safeLower = !g.uppercase && !g.lowercase && !g.digits && !g.symbols ? true : g.lowercase;
  const pw =
    g.mode === "passphrase"
      ? generatePassphrase({
          words: g.words,
          separator: g.separator,
          capitalize: g.capitalize,
          includeNumber: g.includeNumber,
        })
      : generatePassword({
          length: g.length,
          uppercase: g.uppercase,
          lowercase: safeLower,
          digits: g.digits,
          symbols: g.symbols,
          excludeAmbiguous: g.excludeAmbiguous,
        });

  try {
    const stored = await browser.storage.local.get(LOCAL_STORAGE_KEYS.GENERATOR_HISTORY);
    const prev = Array.isArray(stored[LOCAL_STORAGE_KEYS.GENERATOR_HISTORY])
      ? (stored[LOCAL_STORAGE_KEYS.GENERATOR_HISTORY] as Array<{ value: string; createdAt: string }>)
      : [];
    const next = [
      { value: pw, createdAt: new Date().toISOString() },
      ...prev.filter((x) => x.value !== pw),
    ].slice(0, 15);
    await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.GENERATOR_HISTORY]: next });
  } catch {
    // No bloquear generacion por fallo de historial
  }
  return pw;
}

async function registerContextMenus(): Promise<void> {
  try {
    await browser.contextMenus.removeAll();
    browser.contextMenus.create({
      id: "klaveo-root",
      title: "Klaveo",
      contexts: ["editable", "page", "image"],
    });
    browser.contextMenus.create({
      id: "klaveo-fill",
      parentId: "klaveo-root",
      title: "Rellenar credenciales (Ctrl+Shift+L)",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-fill-2fa",
      parentId: "klaveo-root",
      title: "Rellenar código 2FA (Ctrl+Shift+9)",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-fill-card",
      parentId: "klaveo-root",
      title: "Rellenar tarjeta guardada",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-fill-identity",
      parentId: "klaveo-root",
      title: "Rellenar identidad guardada",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-sep-1",
      parentId: "klaveo-root",
      type: "separator",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-copy-user",
      parentId: "klaveo-root",
      title: "Copiar nombre de usuario",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-copy-pass",
      parentId: "klaveo-root",
      title: "Copiar contraseña",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-copy-totp",
      parentId: "klaveo-root",
      title: "Copiar código de verificación (TOTP)",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-sep-2",
      parentId: "klaveo-root",
      type: "separator",
      contexts: ["editable", "page", "image"],
    });
    browser.contextMenus.create({
      id: "klaveo-generate",
      parentId: "klaveo-root",
      title: "Generar y copiar contraseña segura",
      contexts: ["editable", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-capture-qr",
      parentId: "klaveo-root",
      title: "Capturar código QR 2FA de la página",
      contexts: ["image", "page"],
    });
    browser.contextMenus.create({
      id: "klaveo-sep-3",
      parentId: "klaveo-root",
      type: "separator",
      contexts: ["editable", "page", "image"],
    });
    browser.contextMenus.create({
      id: "klaveo-lock",
      parentId: "klaveo-root",
      title: "Bloquear bóveda Klaveo",
      contexts: ["editable", "page", "image"],
    });
  } catch {
    // Evitar errores de registro duplicado en reinicios rapidos
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    await registerContextMenus();
  });

  browser.runtime.onStartup.addListener(async () => {
    await registerContextMenus();
    await refreshActiveTabBadge();
  });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === LOCK_ALARM_NAME) {
      await executeTimeoutAction();
    }
  });

  // Actualizar el contador del icono al cambiar de pestana, navegar o cerrar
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

  browser.tabs.onRemoved.addListener(async (tabId) => {
    try {
      const stored = await browser.storage.session.get(SESSION_STORAGE_KEYS.TAB_CYCLE_STATE);
      const map = stored[SESSION_STORAGE_KEYS.TAB_CYCLE_STATE] as TabCycleState | undefined;
      if (map && String(tabId) in map) {
        const next = { ...map };
        delete next[String(tabId)];
        await browser.storage.session.set({ [SESSION_STORAGE_KEYS.TAB_CYCLE_STATE]: next });
      }
    } catch {
      // Ignorar errores de limpieza en cierre de navegador
    }
  });

  browser.idle.onStateChanged.addListener(async (state) => {
    if (state === "locked") {
      const settings = await getSettings();
      if (settings.lockOnSystemSuspend) {
        await executeTimeoutAction();
      }
    }
  });

  // Comandos nativos de teclado MV3 (Ctrl+Shift+L autorrelleno, Ctrl+Shift+9 codigo 2FA)
  browser.commands.onCommand.addListener(async (command) => {
    const tab = await getActiveWebTab();
    if (!tab?.id || !tab.url) return;

    const sess = await browser.storage.session.get([
      SESSION_STORAGE_KEYS.UNLOCKED,
      SESSION_STORAGE_KEYS.ITEMS,
    ]);
    if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
      await sendToTab(tab.id, {
        type: "SHOW_TOAST",
        message: "Desbloquea Klaveo para usar los atajos de autorrelleno.",
      });
      return;
    }

    const settings = await getSettings();
    const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
    const matchingLogins = items.filter((it) =>
      it.data.login?.uris.some((u) => matchUri(u.uri, tab.url!, u.match ?? settings.defaultUriMatch)),
    );
    if (matchingLogins.length === 0) {
      await sendToTab(tab.id, {
        type: "SHOW_TOAST",
        message: "No hay credenciales coincidentes para este sitio.",
      });
      return;
    }

    // Ciclado persistente en session storage (resiste suspension del service worker)
    const nextIdx = await getNextCycleIndex(tab.id, tab.url, matchingLogins.length);
    const match = matchingLogins[nextIdx]!;
    if (!match.data.login) return;

    if (command === "klaveo-fill-2fa") {
      if (!match.data.login.totpSecret) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "Esta cuenta no tiene secreto 2FA configurado.",
        });
        return;
      }
      const { code } = await generateTotp({ secret: match.data.login.totpSecret });
      await sendToTab(tab.id, {
        type: "FILL_TOTP_ONLY",
        code,
        clipboardClearSeconds: settings.clipboardClearSeconds,
      });
      await recordEntryUsed(match.id);
      await scheduleAutoLock();
      return;
    }

    if (command === "klaveo-autofill") {
      const totp = match.data.login.totpSecret
        ? (await generateTotp({ secret: match.data.login.totpSecret })).code
        : undefined;
      await sendToTab(tab.id, {
        type: "FILL_CREDENTIALS",
        username: match.data.login.username,
        password: match.data.login.password,
        totp,
        copyTotp: settings.copyTotpAfterAutofill,
        clipboardClearSeconds: settings.clipboardClearSeconds,
      });
      await recordEntryUsed(match.id);
      await scheduleAutoLock();
    }
  });

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id || !tab.url) return;
    const settings = await getSettings();

    if (info.menuItemId === "klaveo-lock") {
      await lockVaultNow();
      await sendToTab(tab.id, {
        type: "SHOW_TOAST",
        message: "Bóveda Klaveo bloqueada.",
      });
      return;
    }

    if (info.menuItemId === "klaveo-fill-card" || info.menuItemId === "klaveo-fill-identity") {
      const [sess, lastUsed] = await Promise.all([
        browser.storage.session.get([SESSION_STORAGE_KEYS.UNLOCKED, SESSION_STORAGE_KEYS.ITEMS]),
        getLastUsedMap(),
      ]);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde el icono de la barra para continuar.",
        });
        return;
      }
      const items = sortEntriesByUsage(
        (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[],
        lastUsed,
      );
      if (info.menuItemId === "klaveo-fill-card") {
        const cardEntry = items.find((it) => it.type === "card" && it.data.card);
        if (!cardEntry?.data.card) {
          await sendToTab(tab.id, {
            type: "SHOW_TOAST",
            message: "No hay tarjetas guardadas en Klaveo.",
          });
          return;
        }
        await sendToTab(tab.id, {
          type: "FILL_CARD",
          cardholderName: cardEntry.data.card.cardholderName,
          number: cardEntry.data.card.number,
          expMonth: cardEntry.data.card.expMonth,
          expYear: cardEntry.data.card.expYear,
          code: cardEntry.data.card.code,
        });
        await recordEntryUsed(cardEntry.id);
        await scheduleAutoLock();
        return;
      }
      const idEntry = items.find((it) => it.type === "identity" && it.data.identity);
      if (!idEntry?.data.identity) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "No hay identidades guardadas en Klaveo.",
        });
        return;
      }
      await sendToTab(tab.id, {
        type: "FILL_IDENTITY",
        identity: idEntry.data.identity,
      });
      await recordEntryUsed(idEntry.id);
      await scheduleAutoLock();
      return;
    }

    if (info.menuItemId === "klaveo-capture-qr") {
      const sess = await browser.storage.session.get(SESSION_STORAGE_KEYS.UNLOCKED);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde la barra para guardar códigos QR 2FA.",
        });
        return;
      }
      const res = await captureQrFromTab(tab.id, tab.url);
      await sendToTab(tab.id, {
        type: "SHOW_TOAST",
        message:
          res.captured > 0
            ? `Código QR 2FA capturado (${res.names.join(", ")}) y guardado en Klaveo.`
            : "No se encontró ningún código QR 2FA visible en esta página.",
      });
      return;
    }

    if (info.menuItemId === "klaveo-generate") {
      const pw = await generateAndRecordPassword();
      await sendToTab(tab.id, {
        type: "COPY_TO_CLIPBOARD",
        text: pw,
        label: "Contraseña generada",
        clearAfterSeconds: settings.clipboardClearSeconds,
      });
      return;
    }

    if (
      info.menuItemId === "klaveo-fill" ||
      info.menuItemId === "klaveo-fill-2fa" ||
      info.menuItemId === "klaveo-copy-user" ||
      info.menuItemId === "klaveo-copy-pass" ||
      info.menuItemId === "klaveo-copy-totp"
    ) {
      const sess = await browser.storage.session.get([
        SESSION_STORAGE_KEYS.UNLOCKED,
        SESSION_STORAGE_KEYS.ITEMS,
      ]);
      if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "Desbloquea Klaveo desde el icono de la barra para continuar.",
        });
        return;
      }
      const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
      const match = items.find((it) =>
        it.data.login?.uris.some((u) => matchUri(u.uri, tab.url!, u.match ?? settings.defaultUriMatch)),
      );
      if (!match?.data.login) {
        await sendToTab(tab.id, {
          type: "SHOW_TOAST",
          message: "No hay credenciales guardadas para este sitio.",
        });
        return;
      }
      if (info.menuItemId === "klaveo-copy-user") {
        await sendToTab(tab.id, {
          type: "COPY_TO_CLIPBOARD",
          text: match.data.login.username,
          label: "Usuario",
          clearAfterSeconds: settings.clipboardClearSeconds,
        });
        await scheduleAutoLock();
        return;
      }
      if (info.menuItemId === "klaveo-copy-pass") {
        await sendToTab(tab.id, {
          type: "COPY_TO_CLIPBOARD",
          text: match.data.login.password,
          label: "Contraseña",
          clearAfterSeconds: settings.clipboardClearSeconds,
        });
        await scheduleAutoLock();
        return;
      }
      if (info.menuItemId === "klaveo-copy-totp" || info.menuItemId === "klaveo-fill-2fa") {
        if (!match.data.login.totpSecret) {
          await sendToTab(tab.id, {
            type: "SHOW_TOAST",
            message: "Esta cuenta no tiene un código 2FA asociado.",
          });
          return;
        }
        const { code } = await generateTotp({ secret: match.data.login.totpSecret });
        if (info.menuItemId === "klaveo-copy-totp") {
          await sendToTab(tab.id, {
            type: "COPY_TO_CLIPBOARD",
            text: code,
            label: "Código 2FA",
            clearAfterSeconds: settings.clipboardClearSeconds,
          });
        } else {
          await sendToTab(tab.id, {
            type: "FILL_TOTP_ONLY",
            code,
            clipboardClearSeconds: settings.clipboardClearSeconds,
          });
        }
        await scheduleAutoLock();
        return;
      }
      const totp = match.data.login.totpSecret
        ? (await generateTotp({ secret: match.data.login.totpSecret })).code
        : undefined;
      await sendToTab(tab.id, {
        type: "FILL_CREDENTIALS",
        username: match.data.login.username,
        password: match.data.login.password,
        totp,
        copyTotp: settings.copyTotpAfterAutofill,
        clipboardClearSeconds: settings.clipboardClearSeconds,
      });
      await scheduleAutoLock();
    }
  });

  browser.runtime.onMessage.addListener((rawMsg: unknown, _sender, sendResponse) => {
    const message = rawMsg as ExtensionMessage;
    (async () => {
      try {
        if (message.type === "GET_STATUS") {
          const [sess, vault, settings, pinRec, pendingOps] = await Promise.all([
            browser.storage.session.get([
              SESSION_STORAGE_KEYS.UNLOCKED,
              SESSION_STORAGE_KEYS.ITEMS,
              SESSION_STORAGE_KEYS.CONNECTED,
            ]),
            getEncryptedVault(),
            getSettings(),
            getPinRecord(),
            getPendingSyncOps(),
          ]);
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          sendResponse({
            unlocked: Boolean(sess[SESSION_STORAGE_KEYS.UNLOCKED]),
            hasAccount: Boolean(vault),
            hasPin: Boolean(pinRec && vault && pinRec.userId === vault.userId && settings.pinUnlockEnabled),
            email: vault?.email ?? "",
            itemCount: items.length,
            serverUrl: settings.serverUrl,
            connected: Boolean(sess[SESSION_STORAGE_KEYS.CONNECTED]),
            pendingSyncCount: pendingOps.length,
          } satisfies ExtensionStatusResponse);
          return;
        }

        if (message.type === "GET_ACTIVE_WEB_TAB") {
          const tab = await getActiveWebTab();
          sendResponse({ url: tab?.url ?? "", title: tab?.title ?? "", tabId: tab?.id ?? null });
          return;
        }

        if (message.type === "TEST_SERVER_CONNECTION") {
          const cleanUrl = message.serverUrl.trim().replace(/\/+$/, "");
          try {
            const parsed = new URL(cleanUrl);
            if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
              sendResponse({
                ok: false,
                error: "La URL debe comenzar por https:// o http://",
              } satisfies TestConnectionResponse);
              return;
            }
          } catch {
            sendResponse({
              ok: false,
              error: "Formato de URL inválido.",
            } satisfies TestConnectionResponse);
            return;
          }

          const started = Date.now();
          try {
            const res = await fetch(`${cleanUrl}/v1/auth/prelogin`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: "healthcheck@klaveo.invalid" }),
              signal: AbortSignal.timeout(6000),
            });
            const latencyMs = Date.now() - started;
            if (res.ok || res.status === 400) {
              sendResponse({ ok: true, latencyMs } satisfies TestConnectionResponse);
            } else {
              sendResponse({
                ok: false,
                latencyMs,
                error: `El servidor respondió HTTP ${res.status}`,
              } satisfies TestConnectionResponse);
            }
          } catch (err) {
            sendResponse({
              ok: false,
              error: (err as Error).message || "No se pudo conectar con el servidor.",
            } satisfies TestConnectionResponse);
          }
          return;
        }

        if (message.type === "GENERATE_PASSWORD") {
          const password = await generateAndRecordPassword();
          sendResponse({ ok: true, password });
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

            const kdfParams = createKdfParams();
            const { authHash, localVerifier, protectionKey } = await deriveMasterKeys(
              message.masterPassword,
              base64UrlToBytes(kdfParams.salt),
              kdfParams,
            );

            let userId: string = crypto.randomUUID();
            const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey);
            const rawUserKeyBytes = await decryptBytes(protectionKey, protectedUserKey);
            const rsa = await generateUserRsaKeyPair(userKey, undefined, RSA_DEFAULT_MODULUS_BITS);

            let accessToken: string | null = null;
            let refreshToken: string | null = null;
            let connected = false;

            try {
              const client = createSessionKlaveoClient(serverUrl, null, null);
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
                zeroize(rawUserKeyBytes);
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
                localVerifier,
                protectedUserKey,
                publicKey: rsa.publicKeySpki,
                protectedPrivateKey: rsa.protectedPrivateKey,
              },
              userKey,
              [],
            );
            await savePendingSyncOps([]);

            const userKeyB64 = bytesToBase64Url(rawUserKeyBytes);
            zeroize(rawUserKeyBytes);
            await browser.storage.session.set({
              [SESSION_STORAGE_KEYS.UNLOCKED]: true,
              [SESSION_STORAGE_KEYS.ITEMS]: [],
              [SESSION_STORAGE_KEYS.USER_KEY_B64]: userKeyB64,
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
            let lastApiError: string | null = null;
            try {
              const client = createSessionKlaveoClient(serverUrl, null, null);
              const pre = await client.prelogin(cleanEmail);
              const { authHash, localVerifier, protectionKey } = await deriveMasterKeys(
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

              // Si habia cambios offline pendientes para el mismo usuario, subirlos antes de bajar
              if (cachedVault && cachedVault.userId === loginRes.user.id) {
                const localItems = await decryptCipherList(loginRes.user.id, userKey, cachedVault.ciphers);
                await flushPendingSyncOps(client, loginRes.user.id, userKey, localItems);
              }

              const synced = await client.sync();
              const items = await decryptCipherList(loginRes.user.id, userKey, synced.ciphers);

              await persistEncryptedVault(
                {
                  userId: loginRes.user.id,
                  email: loginRes.user.email,
                  name: loginRes.user.name ?? loginRes.user.email.split("@")[0]!,
                  kdfParams: loginRes.user.kdfParams,
                  localVerifier,
                  protectedUserKey: loginRes.user.protectedUserKey,
                  publicKey: loginRes.user.publicKey,
                  protectedPrivateKey: loginRes.user.protectedPrivateKey,
                },
                userKey,
                items,
              );

              const userKeyB64 = bytesToBase64Url(rawUserKeyBytes);
              zeroize(rawUserKeyBytes);
              await browser.storage.session.set({
                [SESSION_STORAGE_KEYS.UNLOCKED]: true,
                [SESSION_STORAGE_KEYS.ITEMS]: items,
                [SESSION_STORAGE_KEYS.USER_KEY_B64]: userKeyB64,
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
              lastApiError = errObj?.message ?? String(apiErr);
              if (errObj.code === "AUTH_2FA_REQUIRED") {
                sendResponse({
                  ok: false,
                  requires2fa: true,
                  error: errObj.message || "Se requiere código 2FA.",
                } satisfies AuthActionResponse);
                return;
              }
              if (errObj.statusCode && errObj.statusCode < 500) {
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
                error: lastApiError
                  ? `No se pudo iniciar sesión en ${serverUrl}: ${lastApiError}`
                  : "No existe una cuenta con ese correo. Crea una cuenta nueva o revisa la URL del servidor.",
              } satisfies AuthActionResponse);
              return;
            }

            const { authHash, localVerifier, protectionKey } = await deriveMasterKeys(
              message.masterPassword,
              base64UrlToBytes(cachedVault.kdfParams.salt),
              cachedVault.kdfParams,
            );
            const expectedVerifier = cachedVault.localVerifier ?? cachedVault.authHashCheck ?? "";
            const candidateVerifier = cachedVault.localVerifier ? localVerifier : authHash;
            const expBytes = utf8ToBytes(expectedVerifier);
            const candBytes = utf8ToBytes(candidateVerifier);
            const matchOk = constantTimeEqual(expBytes, candBytes);
            zeroize(expBytes, candBytes);
            if (!matchOk) {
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
            const userKeyB64 = bytesToBase64Url(rawUserKeyBytes);
            zeroize(rawUserKeyBytes);

            await browser.storage.session.set({
              [SESSION_STORAGE_KEYS.UNLOCKED]: true,
              [SESSION_STORAGE_KEYS.ITEMS]: items,
              [SESSION_STORAGE_KEYS.USER_KEY_B64]: userKeyB64,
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

        if (message.type === "SET_PIN") {
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.USER_KEY_B64,
            SESSION_STORAGE_KEYS.USER_ID,
          ]);
          const userKeyB64 = sess[SESSION_STORAGE_KEYS.USER_KEY_B64] as string | undefined;
          const userId = sess[SESSION_STORAGE_KEYS.USER_ID] as string | undefined;
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED] || !userKeyB64 || !userId) {
            sendResponse({
              ok: false,
              error: "Desbloquea la bóveda primero para configurar el PIN.",
            });
            return;
          }
          if (!validatePinFormat(message.pin)) {
            sendResponse({
              ok: false,
              error: "El PIN debe tener entre 4 y 32 caracteres.",
            });
            return;
          }
          const rawKey = base64UrlToBytes(userKeyB64);
          try {
            const record = await wrapUserKeyWithPin(userId, message.pin, rawKey);
            const settings = await getSettings();
            await browser.storage.local.set({
              [LOCAL_STORAGE_KEYS.PIN_RECORD]: record,
              [LOCAL_STORAGE_KEYS.SETTINGS]: migrateExtensionSettings({
                ...settings,
                pinUnlockEnabled: true,
              }),
            });
            sendResponse({ ok: true });
          } finally {
            zeroize(rawKey);
          }
          return;
        }

        if (message.type === "CLEAR_PIN") {
          const settings = await getSettings();
          await browser.storage.local.remove(LOCAL_STORAGE_KEYS.PIN_RECORD);
          await browser.storage.local.set({
            [LOCAL_STORAGE_KEYS.SETTINGS]: migrateExtensionSettings({
              ...settings,
              pinUnlockEnabled: false,
            }),
          });
          sendResponse({ ok: true });
          return;
        }

        if (message.type === "UNLOCK_WITH_PIN") {
          const [cachedVault, pinRec] = await Promise.all([getEncryptedVault(), getPinRecord()]);
          if (!cachedVault || !pinRec || pinRec.userId !== cachedVault.userId) {
            sendResponse({
              ok: false,
              pinWiped: true,
              error: "El desbloqueo por PIN no está configurado. Usa tu contraseña maestra.",
            } satisfies AuthActionResponse);
            return;
          }
          try {
            const rawUserKeyBytes = await unwrapUserKeyWithPin(pinRec, message.pin);
            const userKey = await importSymmetricKey(rawUserKeyBytes, false);
            const items = await decryptCipherList(cachedVault.userId, userKey, cachedVault.ciphers);
            const userKeyB64 = bytesToBase64Url(rawUserKeyBytes);
            zeroize(rawUserKeyBytes);

            if (pinRec.failedAttempts > 0) {
              await browser.storage.local.set({
                [LOCAL_STORAGE_KEYS.PIN_RECORD]: { ...pinRec, failedAttempts: 0 },
              });
            }

            await browser.storage.session.set({
              [SESSION_STORAGE_KEYS.UNLOCKED]: true,
              [SESSION_STORAGE_KEYS.ITEMS]: items,
              [SESSION_STORAGE_KEYS.USER_KEY_B64]: userKeyB64,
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
          } catch {
            const nextFails = pinRec.failedAttempts + 1;
            const remaining = Math.max(0, PIN_MAX_ATTEMPTS - nextFails);
            if (remaining === 0) {
              const settings = await getSettings();
              await browser.storage.local.remove(LOCAL_STORAGE_KEYS.PIN_RECORD);
              await browser.storage.local.set({
                [LOCAL_STORAGE_KEYS.SETTINGS]: migrateExtensionSettings({
                  ...settings,
                  pinUnlockEnabled: false,
                }),
              });
              sendResponse({
                ok: false,
                pinWiped: true,
                remainingAttempts: 0,
                error: "PIN bloqueado tras 5 intentos fallidos. Introduce tu contraseña maestra.",
              } satisfies AuthActionResponse);
            } else {
              await browser.storage.local.set({
                [LOCAL_STORAGE_KEYS.PIN_RECORD]: { ...pinRec, failedAttempts: nextFails },
              });
              sendResponse({
                ok: false,
                remainingAttempts: remaining,
                error: `PIN incorrecto. Quedan ${remaining} intento(s).`,
              } satisfies AuthActionResponse);
            }
          }
          return;
        }

        if (message.type === "SYNC_VAULT") {
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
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
            const client = createSessionKlaveoClient(
              settings.serverUrl,
              accessToken,
              (sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined) ?? null,
            );
            const userKey = await importSymmetricKey(base64UrlToBytes(userKeyB64), false);
            const localItems = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];

            // 1. Subir primero operaciones pendientes offline
            await flushPendingSyncOps(client, userId, userKey, localItems);

            // 2. Descargar estado remoto actualizado
            const synced = await client.sync();
            const items = await decryptCipherList(userId, userKey, synced.ciphers);
            await saveUpdatedItemsAndPush(items);
            await refreshActiveTabBadge();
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
          await performSignOut();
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
          const entryType = message.entryType ?? "login";
          const cleanTotp = normalizeTotpInput(message.totpSecret);

          const normalizedUris =
            message.uris && message.uris.length > 0
              ? message.uris
                  .filter((u) => u.uri.trim().length > 0)
                  .map((u) => ({ uri: u.uri.trim(), match: u.match ?? ("domain" as const) }))
              : message.url?.trim()
                ? [{ uri: message.url.trim(), match: "domain" as const }]
                : [];

          const entry: ExtensionCipherEntry = {
            id: crypto.randomUUID(),
            type: entryType,
            favorite: Boolean(message.favorite),
            data: {
              name: message.name.trim(),
              notes: message.notes?.trim() ?? "",
              customFields: (message.customFields ?? []).filter((f) => f.name.trim().length > 0),
              ...(entryType === "login"
                ? {
                    login: {
                      username: (message.username ?? "").trim(),
                      password: message.password ?? "",
                      totpSecret: cleanTotp,
                      uris: normalizedUris,
                      passwordUpdatedAt: new Date().toISOString(),
                      passwordHistory: [],
                    },
                  }
                : {}),
              ...(entryType === "card" && message.card
                ? {
                    card: {
                      cardholderName: message.card.cardholderName.trim(),
                      number: message.card.number.trim(),
                      brand: message.card.brand?.trim() || detectCardBrand(message.card.number),
                      expMonth: message.card.expMonth.trim(),
                      expYear: message.card.expYear.trim(),
                      code: message.card.code.trim(),
                    },
                  }
                : {}),
              ...(entryType === "identity" && message.identity
                ? {
                    identity: {
                      title: message.identity.title?.trim() ?? "",
                      firstName: message.identity.firstName.trim(),
                      lastName: message.identity.lastName.trim(),
                      company: message.identity.company?.trim() ?? "",
                      email: message.identity.email.trim(),
                      phone: message.identity.phone?.trim() ?? "",
                      address1: message.identity.address1?.trim() ?? "",
                      city: message.identity.city?.trim() ?? "",
                      postalCode: message.identity.postalCode?.trim() ?? "",
                      country: message.identity.country?.trim() ?? "",
                      taxId: message.identity.taxId?.trim() ?? "",
                    },
                  }
                : {}),
            },
          };
          const updated = [entry, ...items];
          await saveUpdatedItemsAndPush(updated, { entry, isNew: true });
          await scheduleAutoLock();
          await refreshActiveTabBadge();
          sendResponse({ ok: true, id: entry.id });
          return;
        }

        if (message.type === "UPDATE_ENTRY") {
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ ok: false });
            return;
          }
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const idx = items.findIndex((i) => i.id === message.entryId);
          if (idx === -1) {
            sendResponse({ ok: false });
            return;
          }
          const target = items[idx]!;
          const cleanTotp =
            message.totpSecret !== undefined
              ? normalizeTotpInput(message.totpSecret)
              : target.data.login?.totpSecret;

          let nextUris = target.data.login?.uris ?? [];
          if (message.uris !== undefined) {
            nextUris = message.uris
              .filter((u) => u.uri.trim().length > 0)
              .map((u) => ({ uri: u.uri.trim(), match: u.match ?? ("domain" as const) }));
          } else if (message.url !== undefined) {
            const cleanUrl = message.url.trim();
            if (cleanUrl) {
              const rest = nextUris.slice(1);
              nextUris = [{ uri: cleanUrl, match: nextUris[0]?.match ?? "domain" }, ...rest];
            } else {
              nextUris = nextUris.slice(1);
            }
          }

          const prevPassword = target.data.login?.password ?? "";
          const nextPassword = message.password ?? prevPassword;
          const prevHistory = target.data.login?.passwordHistory ?? [];
          const nextHistory =
            target.type === "login" && prevPassword && nextPassword !== prevPassword
              ? [{ password: prevPassword, changedAt: new Date().toISOString() }, ...prevHistory].slice(0, 10)
              : prevHistory;

          const updatedEntry: ExtensionCipherEntry = {
            ...target,
            favorite: message.favorite ?? target.favorite,
            data: {
              ...target.data,
              name: message.name.trim() || target.data.name,
              notes: message.notes ?? target.data.notes,
              customFields:
                message.customFields !== undefined
                  ? message.customFields.filter((f) => f.name.trim().length > 0)
                  : target.data.customFields ?? [],
              ...(target.type === "login"
                ? {
                    login: {
                      username: message.username ?? target.data.login?.username ?? "",
                      password: nextPassword,
                      totpSecret: cleanTotp,
                      uris: nextUris,
                      passwordUpdatedAt:
                        nextPassword !== prevPassword
                          ? new Date().toISOString()
                          : target.data.login?.passwordUpdatedAt,
                      passwordHistory: nextHistory,
                    },
                  }
                : {}),
              ...(target.type === "card" && message.card
                ? {
                    card: {
                      cardholderName: message.card.cardholderName.trim(),
                      number: message.card.number.trim(),
                      brand: message.card.brand?.trim() || detectCardBrand(message.card.number),
                      expMonth: message.card.expMonth.trim(),
                      expYear: message.card.expYear.trim(),
                      code: message.card.code.trim(),
                    },
                  }
                : {}),
              ...(target.type === "identity" && message.identity
                ? {
                    identity: {
                      title: message.identity.title?.trim() ?? "",
                      firstName: message.identity.firstName.trim(),
                      lastName: message.identity.lastName.trim(),
                      company: message.identity.company?.trim() ?? "",
                      email: message.identity.email.trim(),
                      phone: message.identity.phone?.trim() ?? "",
                      address1: message.identity.address1?.trim() ?? "",
                      city: message.identity.city?.trim() ?? "",
                      postalCode: message.identity.postalCode?.trim() ?? "",
                      country: message.identity.country?.trim() ?? "",
                      taxId: message.identity.taxId?.trim() ?? "",
                    },
                  }
                : {}),
            },
          };
          const updated = [...items];
          updated[idx] = updatedEntry;
          await saveUpdatedItemsAndPush(updated, { entry: updatedEntry, isNew: false });
          await scheduleAutoLock();
          await refreshActiveTabBadge();
          sendResponse({ ok: true, entry: updatedEntry });
          return;
        }

        if (message.type === "TOGGLE_FAVORITE") {
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ ok: false });
            return;
          }
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const idx = items.findIndex((i) => i.id === message.entryId);
          if (idx === -1) {
            sendResponse({ ok: false });
            return;
          }
          const updatedEntry: ExtensionCipherEntry = {
            ...items[idx]!,
            favorite: !items[idx]!.favorite,
          };
          const updated = [...items];
          updated[idx] = updatedEntry;
          await saveUpdatedItemsAndPush(updated, { entry: updatedEntry, isNew: false });
          sendResponse({ ok: true, favorite: updatedEntry.favorite });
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
              const client = createSessionKlaveoClient(
                settings.serverUrl,
                accessToken,
                (sess[SESSION_STORAGE_KEYS.REFRESH_TOKEN] as string | undefined) ?? null,
              );
              await client.deleteCipher(message.entryId, false);
              await dequeuePendingSyncOp(message.entryId);
            } catch {
              await enqueuePendingSyncOp({ id: message.entryId, op: "delete" });
            }
          } else {
            await enqueuePendingSyncOp({ id: message.entryId, op: "delete" });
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
          const [sess, lastUsed] = await Promise.all([
            browser.storage.session.get([
              SESSION_STORAGE_KEYS.UNLOCKED,
              SESSION_STORAGE_KEYS.ITEMS,
            ]),
            getLastUsedMap(),
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ unlocked: false, enabled: true, matches: [] satisfies InlineMatchSummary[] });
            return;
          }
          const items = sortEntriesByUsage(
            (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[],
            lastUsed,
          );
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
          sendResponse({
            unlocked: true,
            enabled: true,
            insecure: isInsecureUrl(message.url),
            matches,
          });
          return;
        }

        if (message.type === "REQUEST_AUTOFILL_ON_LOAD") {
          const settings = await getSettings();
          if (!settings.autofillOnPageLoad || isInsecureUrl(message.url)) {
            sendResponse({ shouldFill: false });
            return;
          }
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ shouldFill: false });
            return;
          }
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const match = items.find((it) =>
            it.data.login?.uris.some((u) =>
              matchUri(u.uri, message.url, u.match ?? settings.defaultUriMatch),
            ),
          );
          if (!match?.data.login) {
            sendResponse({ shouldFill: false });
            return;
          }
          const totp = match.data.login.totpSecret
            ? (await generateTotp({ secret: match.data.login.totpSecret })).code
            : undefined;
          await scheduleAutoLock();
          sendResponse({
            shouldFill: true,
            username: match.data.login.username,
            password: match.data.login.password,
            totp,
            copyTotp: settings.copyTotpAfterAutofill,
            clipboardClearSeconds: settings.clipboardClearSeconds,
          });
          return;
        }

        if (message.type === "GET_MATCHES_FOR_URL") {
          const [settings, sess, lastUsed] = await Promise.all([
            getSettings(),
            browser.storage.session.get([
              SESSION_STORAGE_KEYS.UNLOCKED,
              SESSION_STORAGE_KEYS.ITEMS,
            ]),
            getLastUsedMap(),
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ unlocked: false, matches: [], all: [] });
            return;
          }
          const items = sortEntriesByUsage(
            (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[],
            lastUsed,
          );
          const matches = items.filter((it) =>
            it.data.login?.uris.some((u) =>
              matchUri(u.uri, message.url, u.match ?? settings.defaultUriMatch),
            ),
          );
          sendResponse({ unlocked: true, matches, all: items });
          return;
        }

        if (message.type === "GET_ALL_ITEMS") {
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          sendResponse({
            unlocked: Boolean(sess[SESSION_STORAGE_KEYS.UNLOCKED]),
            items: (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[],
          });
          return;
        }

        if (message.type === "FILL_ACTIVE_TAB") {
          const [tab, sess, settings] = await Promise.all([
            getActiveWebTab(),
            browser.storage.session.get(SESSION_STORAGE_KEYS.ITEMS),
            getSettings(),
          ]);
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const entry = items.find((i) => i.id === message.entryId);
          if (!tab?.id || !entry) {
            sendResponse({
              ok: false,
              filled: false,
              error: "No hay ninguna pestaña web activa para rellenar.",
            } satisfies FillActionResponse);
            return;
          }

          if (entry.data.login) {
            const totp = entry.data.login.totpSecret
              ? (await generateTotp({ secret: entry.data.login.totpSecret })).code
              : undefined;
            const res = await sendToTab<{ filled?: boolean }>(tab.id, {
              type: "FILL_CREDENTIALS",
              username: entry.data.login.username,
              password: entry.data.login.password,
              totp,
              copyTotp: settings.copyTotpAfterAutofill,
              clipboardClearSeconds: settings.clipboardClearSeconds,
            });
            if (res.ok && res.data?.filled) {
              await recordEntryUsed(entry.id);
            }
            await scheduleAutoLock();
            if (!res.ok) {
              sendResponse({ ok: false, filled: false, error: res.error } satisfies FillActionResponse);
              return;
            }
            sendResponse({
              ok: Boolean(res.data?.filled),
              filled: Boolean(res.data?.filled),
              totpCopied: Boolean(totp && settings.copyTotpAfterAutofill),
              error: res.data?.filled ? undefined : "No se detectaron campos de acceso visibles en esta página.",
            } satisfies FillActionResponse);
            return;
          }

          if (entry.data.card) {
            const res = await sendToTab<{ filled?: boolean }>(tab.id, {
              type: "FILL_CARD",
              cardholderName: entry.data.card.cardholderName,
              number: entry.data.card.number,
              expMonth: entry.data.card.expMonth,
              expYear: entry.data.card.expYear,
              code: entry.data.card.code,
            });
            if (res.ok && res.data?.filled) {
              await recordEntryUsed(entry.id);
            }
            await scheduleAutoLock();
            if (!res.ok) {
              sendResponse({ ok: false, filled: false, error: res.error } satisfies FillActionResponse);
              return;
            }
            sendResponse({
              ok: Boolean(res.data?.filled),
              filled: Boolean(res.data?.filled),
              totpCopied: false,
              error: res.data?.filled ? undefined : "No se detectaron campos de tarjeta visibles en esta página.",
            } satisfies FillActionResponse);
            return;
          }

          if (entry.data.identity) {
            const res = await sendToTab<{ filled?: boolean }>(tab.id, {
              type: "FILL_IDENTITY",
              identity: entry.data.identity,
            });
            if (res.ok && res.data?.filled) {
              await recordEntryUsed(entry.id);
            }
            await scheduleAutoLock();
            if (!res.ok) {
              sendResponse({ ok: false, filled: false, error: res.error } satisfies FillActionResponse);
              return;
            }
            sendResponse({
              ok: Boolean(res.data?.filled),
              filled: Boolean(res.data?.filled),
              totpCopied: false,
              error: res.data?.filled ? undefined : "No se detectaron campos de identidad visibles en esta página.",
            } satisfies FillActionResponse);
            return;
          }

          sendResponse({ ok: false, filled: false } satisfies FillActionResponse);
          return;
        }

        if (message.type === "FILL_ACTIVE_TAB_TOTP") {
          const [tab, sess, settings] = await Promise.all([
            getActiveWebTab(),
            browser.storage.session.get(SESSION_STORAGE_KEYS.ITEMS),
            getSettings(),
          ]);
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const entry = items.find((i) => i.id === message.entryId);
          if (tab?.id && entry?.data.login?.totpSecret) {
            const { code } = await generateTotp({ secret: entry.data.login.totpSecret });
            const res = await sendToTab<{ filled?: boolean }>(tab.id, {
              type: "FILL_TOTP_ONLY",
              code,
              clipboardClearSeconds: settings.clipboardClearSeconds,
            });
            await scheduleAutoLock();
            if (!res.ok) {
              sendResponse({ ok: false, filled: false, code, error: res.error } satisfies FillActionResponse);
              return;
            }
            sendResponse({ ok: true, filled: Boolean(res.data?.filled), code } satisfies FillActionResponse);
            return;
          }
          sendResponse({ ok: false, filled: false } satisfies FillActionResponse);
          return;
        }

        if (message.type === "CAPTURE_PAGE_QR") {
          const tab = await getActiveWebTab();
          if (!tab?.id) {
            sendResponse({ ok: false, captured: 0, names: [] } satisfies CaptureQrResponse);
            return;
          }
          const res = await captureQrFromTab(tab.id, tab.url);
          await scheduleAutoLock();
          sendResponse(res);
          return;
        }

        if (message.type === "IMPORT_OTP_URIS") {
          const res = await importOtpUrisToVault(message.uris, message.sourceUrl);
          await scheduleAutoLock();
          sendResponse(res);
          return;
        }

        if (message.type === "GET_EXCLUDED_DOMAINS") {
          sendResponse({ domains: await getExcludedDomains() });
          return;
        }

        if (message.type === "ADD_EXCLUDED_DOMAIN") {
          const clean = normalizeExcludedDomain(message.domainOrUrl);
          if (!clean) {
            sendResponse({ ok: false, domains: await getExcludedDomains() });
            return;
          }
          const prev = await getExcludedDomains();
          const next = Array.from(new Set([...prev, clean])).sort();
          await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.NEVER_SAVE_DOMAINS]: next });
          await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: null });
          sendResponse({ ok: true, domain: clean, domains: next });
          return;
        }

        if (message.type === "REMOVE_EXCLUDED_DOMAIN") {
          const prev = await getExcludedDomains();
          const next = prev.filter((d) => d !== message.domain);
          await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.NEVER_SAVE_DOMAINS]: next });
          sendResponse({ ok: true, domains: next });
          return;
        }

        if (message.type === "CHECK_LOGIN_SAVE_STATUS") {
          const [settings, excludedDomains] = await Promise.all([
            getSettings(),
            getExcludedDomains(),
          ]);
          if (!settings.offerSaveAndUpdate || isUrlExcluded(message.url, excludedDomains)) {
            sendResponse({ action: "ignore" });
            return;
          }
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ action: "ignore" });
            return;
          }
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          const siteMatches = items.filter((it) =>
            it.data.login?.uris.some((u) =>
              matchUri(u.uri, message.url, u.match ?? settings.defaultUriMatch),
            ),
          );
          const sameUser = siteMatches.find(
            (it) =>
              (it.data.login?.username ?? "").trim().toLowerCase() ===
              message.username.trim().toLowerCase(),
          );
          let hostname = "";
          try {
            hostname = new URL(message.url).hostname;
          } catch {
            hostname = "";
          }

          if (sameUser?.data.login) {
            if (sameUser.data.login.password === message.password) {
              await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: null });
              sendResponse({ action: "unchanged" });
            } else {
              const pending: PendingSaveCandidate = {
                url: message.url,
                hostname,
                username: message.username,
                password: message.password,
                mode: "update",
                updateEntryId: sameUser.id,
                entryName: sameUser.data.name,
                createdAt: Date.now(),
              };
              await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: pending });
              sendResponse({
                action: "update",
                entryId: sameUser.id,
                name: sameUser.data.name,
              });
            }
            return;
          }

          const pending: PendingSaveCandidate = {
            url: message.url,
            hostname,
            username: message.username,
            password: message.password,
            mode: "new",
            createdAt: Date.now(),
          };
          await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: pending });
          sendResponse({ action: "new" });
          return;
        }

        if (message.type === "GET_PENDING_SAVE") {
          const [settings, excludedDomains] = await Promise.all([
            getSettings(),
            getExcludedDomains(),
          ]);
          if (!settings.offerSaveAndUpdate || isUrlExcluded(message.url, excludedDomains)) {
            sendResponse({ pending: null });
            return;
          }
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.PENDING_SAVE,
          ]);
          const pending = sess[SESSION_STORAGE_KEYS.PENDING_SAVE] as PendingSaveCandidate | null | undefined;
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED] || !pending) {
            sendResponse({ pending: null });
            return;
          }
          if (Date.now() - pending.createdAt > PENDING_SAVE_TTL_MS) {
            await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: null });
            sendResponse({ pending: null });
            return;
          }
          if (matchUri(pending.url, message.url, "domain")) {
            sendResponse({ pending });
          } else {
            sendResponse({ pending: null });
          }
          return;
        }

        if (message.type === "CLEAR_PENDING_SAVE") {
          await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: null });
          sendResponse({ ok: true });
          return;
        }

        if (message.type === "SAVE_DETECTED_LOGIN") {
          await browser.storage.session.set({ [SESSION_STORAGE_KEYS.PENDING_SAVE]: null });
          const sess = await browser.storage.session.get([
            SESSION_STORAGE_KEYS.UNLOCKED,
            SESSION_STORAGE_KEYS.ITEMS,
          ]);
          if (!sess[SESSION_STORAGE_KEYS.UNLOCKED]) {
            sendResponse({ saved: false });
            return;
          }
          const items = (sess[SESSION_STORAGE_KEYS.ITEMS] ?? []) as ExtensionCipherEntry[];
          if (message.updateEntryId) {
            const idx = items.findIndex((i) => i.id === message.updateEntryId);
            if (idx >= 0 && items[idx]?.data.login) {
              const target = items[idx]!;
              const prevPass = target.data.login!.password;
              const prevHistory = target.data.login!.passwordHistory ?? [];
              const nextHistory =
                prevPass && prevPass !== message.password
                  ? [{ password: prevPass, changedAt: new Date().toISOString() }, ...prevHistory].slice(0, 10)
                  : prevHistory;
              const updatedEntry: ExtensionCipherEntry = {
                ...target,
                data: {
                  ...target.data,
                  login: {
                    ...target.data.login!,
                    username: message.username,
                    password: message.password,
                    passwordUpdatedAt: new Date().toISOString(),
                    passwordHistory: nextHistory,
                  },
                },
              };
              const updated = [...items];
              updated[idx] = updatedEntry;
              await saveUpdatedItemsAndPush(updated, { entry: updatedEntry, isNew: false });
              await refreshActiveTabBadge();
              sendResponse({ saved: true, id: updatedEntry.id, updated: true });
              return;
            }
          }
          let host = "Sitio web";
          try {
            host = new URL(message.url).hostname.replace(/^www\./, "");
          } catch {
            host = "Sitio web";
          }
          const next: ExtensionCipherEntry = {
            id: crypto.randomUUID(),
            type: "login",
            favorite: false,
            data: {
              name: host,
              notes: "Guardado desde la extensión Klaveo",
              customFields: [],
              login: {
                username: message.username,
                password: message.password,
                uris: [{ uri: message.url, match: "domain" }],
                passwordUpdatedAt: new Date().toISOString(),
                passwordHistory: [],
              },
            },
          };
          const updated = [next, ...items];
          await saveUpdatedItemsAndPush(updated, { entry: next, isNew: true });
          await refreshActiveTabBadge();
          sendResponse({ saved: true, id: next.id, updated: false });
          return;
        }

        if (message.type === "GET_SETTINGS") {
          sendResponse(await getSettings());
          return;
        }

        if (message.type === "UPDATE_SETTINGS") {
          const migrated = migrateExtensionSettings(message.settings);
          await browser.storage.local.set({ [LOCAL_STORAGE_KEYS.SETTINGS]: migrated });
          if (!migrated.pinUnlockEnabled) {
            await browser.storage.local.remove(LOCAL_STORAGE_KEYS.PIN_RECORD);
          }
          await scheduleAutoLock();
          await refreshActiveTabBadge();
          sendResponse(migrated);
          return;
        }

        sendResponse({ ok: false, error: "Tipo de mensaje no soportado." });
      } catch (err) {
        sendResponse({
          ok: false,
          error: (err as Error).message || "Error interno en el servicio de fondo.",
        });
      }
    })();
    return true;
  });
});
