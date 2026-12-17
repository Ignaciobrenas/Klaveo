// Preferencias persistentes del cliente web en localStorage con validacion estricta de rangos
export interface WebPreferences {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  privacyMode: boolean;
  sidebarCollapsed: boolean;
  compactDensity: boolean;
  defaultVaultTab: "all" | "favorites" | "recent";
  generatorLength: number;
  generatorWords: number;
}

const DEFAULT_PREFERENCES: WebPreferences = {
  autoLockMinutes: 15,
  clipboardClearSeconds: 30,
  privacyMode: false,
  sidebarCollapsed: false,
  compactDensity: false,
  defaultVaultTab: "all",
  generatorLength: 20,
  generatorWords: 5,
};

const STORAGE_KEY = "klaveo-web-preferences-v1";

function sanitizePreferences(input: Partial<WebPreferences> | null | undefined): WebPreferences {
  const raw = input ?? {};
  const autoLock =
    typeof raw.autoLockMinutes === "number" &&
    Number.isFinite(raw.autoLockMinutes) &&
    raw.autoLockMinutes >= 0 &&
    raw.autoLockMinutes <= 1440
      ? Math.round(raw.autoLockMinutes)
      : DEFAULT_PREFERENCES.autoLockMinutes;
  const clipClear =
    typeof raw.clipboardClearSeconds === "number" &&
    Number.isFinite(raw.clipboardClearSeconds) &&
    raw.clipboardClearSeconds >= 0 &&
    raw.clipboardClearSeconds <= 300
      ? Math.round(raw.clipboardClearSeconds)
      : DEFAULT_PREFERENCES.clipboardClearSeconds;
  const genLen =
    typeof raw.generatorLength === "number" &&
    Number.isFinite(raw.generatorLength) &&
    raw.generatorLength >= 8 &&
    raw.generatorLength <= 64
      ? Math.round(raw.generatorLength)
      : DEFAULT_PREFERENCES.generatorLength;
  const genWords =
    typeof raw.generatorWords === "number" &&
    Number.isFinite(raw.generatorWords) &&
    raw.generatorWords >= 3 &&
    raw.generatorWords <= 10
      ? Math.round(raw.generatorWords)
      : DEFAULT_PREFERENCES.generatorWords;
  const tab =
    raw.defaultVaultTab === "favorites" || raw.defaultVaultTab === "recent"
      ? raw.defaultVaultTab
      : "all";

  return {
    autoLockMinutes: autoLock,
    clipboardClearSeconds: clipClear,
    privacyMode: Boolean(raw.privacyMode),
    sidebarCollapsed: Boolean(raw.sidebarCollapsed),
    compactDensity: Boolean(raw.compactDensity),
    defaultVaultTab: tab,
    generatorLength: genLen,
    generatorWords: genWords,
  };
}

/**
 * Carga las preferencias persistidas del usuario aplicando valores por defecto seguros.
 */
export function loadWebPreferences(): WebPreferences {
  try {
    if (typeof localStorage === "undefined") {
      return { ...DEFAULT_PREFERENCES };
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw) as Partial<WebPreferences>);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/**
 * Guarda las preferencias del usuario en localStorage.
 */
export function saveWebPreferences(prefs: WebPreferences): WebPreferences {
  const validated = sanitizePreferences(prefs);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
    }
  } catch {
    // Ignorar errores de almacenamiento restringido
  }
  return validated;
}

/**
 * Restablece las preferencias del usuario a los valores iniciales.
 */
export function resetWebPreferences(): WebPreferences {
  return saveWebPreferences({ ...DEFAULT_PREFERENCES });
}
