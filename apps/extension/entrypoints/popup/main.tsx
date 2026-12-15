// Popup completo estilo Bitwarden (380x600 y popout adaptable):
// Boveda CRUD 4 tipos (Acceso, Tarjeta, Identidad, Nota), Historial de contraseñas, Campos personalizados,
// Desbloqueo PIN cifrado, Cuenta atras de portapapeles, 2FA con siguiente codigo, Generador persistente y Salud
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  Check,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  History,
  IdCard,
  ImageUp,
  KeyRound,
  Lock,
  LogOut,
  PanelRightOpen,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  SendHorizontal,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SquareArrowOutUpRight,
  Star,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  evaluatePasswordStrength,
  generatePassphrase,
  generatePassword,
  generateTotpWithNext,
} from "@klaveo/crypto";
import {
  type ExtensionSettings,
  isInsecureUrl,
  migrateExtensionSettings,
  translate,
} from "@klaveo/shared";
import {
  Banner,
  BitwardenCipherAvatar,
  Button,
  Checkbox,
  Input,
  KlaveoLogo,
  KlaveoMotionProvider,
  LocaleToggle,
  PasswordField,
  Textarea,
  ThemeToggle,
  TotpRing,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import {
  type AuthActionResponse,
  type CaptureQrResponse,
  type CustomFieldInput,
  type ExtensionCipherEntry,
  type ExtensionMessage,
  type ExtensionStatusResponse,
  type FillActionResponse,
  LOCAL_STORAGE_KEYS,
} from "../../lib/messages";
import {
  generatePlusEmailAlias,
  generateRandomHandle,
} from "../../lib/domain-utils";
import { decodeOtpUrisFromImageBlob } from "../../lib/qr-capture";
import "../style.css";

type PopupTab = "vault" | "totp" | "generator" | "settings";
type AuthView = "login" | "register" | "unlock";
type TypeFilter = "all" | "login" | "card" | "identity" | "note";

interface TotpState {
  code: string;
  nextCode: string;
  remaining: number;
  period: number;
}

interface GeneratorHistoryItem {
  value: string;
  createdAt: string;
}

function deriveWebVaultUrl(apiUrl: string): string {
  try {
    const u = new URL(apiUrl);
    if ((u.hostname === "localhost" || u.hostname === "127.0.0.1") && u.port === "3000") {
      return `${u.protocol}//${u.hostname}:5173`;
    }
    return apiUrl.replace(/\/\/api\./, "//");
  } catch {
    return "http://localhost:5173";
  }
}

function maskCardNumber(num: string): string {
  const clean = num.replace(/\s+/g, "");
  if (clean.length <= 4) return "••••";
  return `•••• •••• •••• ${clean.slice(-4)}`;
}

function getDisplayHost(rawUrl: string): { host: string; isHttps: boolean; isWeb: boolean } {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return {
        host: u.hostname.replace(/^www\./, ""),
        isHttps: u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1",
        isWeb: true,
      };
    }
  } catch {
    // URL no web
  }
  return { host: "", isHttps: true, isWeb: false };
}

function renderColorizedSecret(secret: string): React.ReactNode {
  return Array.from(secret).map((ch, idx) => {
    if (/\d/.test(ch)) {
      return (
        <span key={idx} className="klaveo-pw-digit">
          {ch}
        </span>
      );
    }
    if (/[^a-zA-Z0-9\s]/.test(ch)) {
      return (
        <span key={idx} className="klaveo-pw-symbol">
          {ch}
        </span>
      );
    }
    return <React.Fragment key={idx}>{ch}</React.Fragment>;
  });
}

function PopupApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const isEn = locale === "en";

  const [settings, setSettings] = useState<ExtensionSettings>(() => migrateExtensionSettings({}));
  const [unlocked, setUnlocked] = useState(false);
  const [hasAccount, setHasAccount] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [usePinMode, setUsePinMode] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [authView, setAuthView] = useState<AuthView>("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [serverUrl, setServerUrl] = useState("http://localhost:3000");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<PopupTab>("vault");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [healthOnly, setHealthOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [activeUrl, setActiveUrl] = useState("");
  const [matches, setMatches] = useState<ExtensionCipherEntry[]>([]);
  const [allItems, setAllItems] = useState<ExtensionCipherEntry[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPassHistory, setShowPassHistory] = useState(false);
  const [revealPass, setRevealPass] = useState(false);
  const [revealCard, setRevealCard] = useState(false);
  const [revealedCustomIdx, setRevealedCustomIdx] = useState<Record<number, boolean>>({});
  const [feedback, setFeedback] = useState<{ text: string; variant: "info" | "danger" } | null>(null);
  const [clipboardRemaining, setClipboardRemaining] = useState<number>(0);
  const [capturingQr, setCapturingQr] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  // Alta / Edicion rapida (Acceso, Tarjeta, Identidad o Nota)
  const [addingQuick, setAddingQuick] = useState(false);
  const [quickType, setQuickType] = useState<ExtensionCipherEntry["type"]>("login");
  const [quickName, setQuickName] = useState("");
  const [quickUser, setQuickUser] = useState("");
  const [quickPass, setQuickPass] = useState("");
  const [quickUris, setQuickUris] = useState<string[]>([""]);
  const [quickTotp, setQuickTotp] = useState("");
  const [quickNotes, setQuickNotes] = useState("");
  const [quickCustomFields, setQuickCustomFields] = useState<CustomFieldInput[]>([]);
  const [quickCardHolder, setQuickCardHolder] = useState("");
  const [quickCardNumber, setQuickCardNumber] = useState("");
  const [quickCardBrand, setQuickCardBrand] = useState("");
  const [quickCardMonth, setQuickCardMonth] = useState("01");
  const [quickCardYear, setQuickCardYear] = useState("2028");
  const [quickCardCvv, setQuickCardCvv] = useState("");
  const [quickIdFirst, setQuickIdFirst] = useState("");
  const [quickIdLast, setQuickIdLast] = useState("");
  const [quickIdEmail, setQuickIdEmail] = useState("");
  const [quickIdPhone, setQuickIdPhone] = useState("");
  const [quickIdCompany, setQuickIdCompany] = useState("");
  const [quickIdAddress, setQuickIdAddress] = useState("");
  const [quickIdCity, setQuickIdCity] = useState("");
  const [quickIdPostal, setQuickIdPostal] = useState("");
  const [quickIdCountry, setQuickIdCountry] = useState("");
  const [quickIdTaxId, setQuickIdTaxId] = useState("");

  // Generador estilo Bitwarden con 3 modos (contraseña, frase, alias/usuario) e historial persistente
  const [genMode, setGenMode] = useState<"password" | "passphrase" | "username">("password");
  const [usernameKind, setUsernameKind] = useState<"alias" | "handle">("alias");
  const [genLength, setGenLength] = useState(20);
  const [genWords, setGenWords] = useState(5);
  const [genSeparator, setGenSeparator] = useState("-");
  const [genCapitalize, setGenCapitalize] = useState(true);
  const [genIncludeNumber, setGenIncludeNumber] = useState(true);
  const [genUpper, setGenUpper] = useState(true);
  const [genLower, setGenLower] = useState(true);
  const [genDigits, setGenDigits] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);
  const [genNoAmbiguous, setGenNoAmbiguous] = useState(false);
  const [showGenHistory, setShowGenHistory] = useState(false);
  const [genHistory, setGenHistory] = useState<GeneratorHistoryItem[]>([]);
  const [generatedPw, setGeneratedPw] = useState(() =>
    generatePassword({ length: 20, uppercase: true, lowercase: true, digits: true, symbols: true }),
  );
  const [totpMap, setTotpMap] = useState<Record<string, TotpState>>({});

  const persistSettingsPatch = async (patch: Partial<ExtensionSettings>) => {
    const next = migrateExtensionSettings({ ...settings, ...patch });
    setSettings(next);
    if (patch.theme) setTheme(next.theme);
    if (patch.locale) setLocale(next.locale);
    try {
      await browser.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        settings: next,
      } satisfies ExtensionMessage);
    } catch {
      // Ignorar si SW no responde
    }
  };

  const pushGenHistory = (value: string) => {
    setGenHistory((prev) => {
      const next = [
        { value, createdAt: new Date().toISOString() },
        ...prev.filter((x) => x.value !== value),
      ].slice(0, 15);
      void browser.storage.local.set({ [LOCAL_STORAGE_KEYS.GENERATOR_HISTORY]: next }).catch(() => undefined);
      return next;
    });
  };

  const regenerateSecret = (opts?: {
    mode?: "password" | "passphrase" | "username";
    userKind?: "alias" | "handle";
    len?: number;
    words?: number;
    separator?: string;
    capitalize?: boolean;
    includeNumber?: boolean;
    upper?: boolean;
    lower?: boolean;
    digits?: boolean;
    symbols?: boolean;
    noAmbiguous?: boolean;
    persist?: boolean;
  }) => {
    const mode = opts?.mode ?? genMode;
    const uKind = opts?.userKind ?? usernameKind;
    const len = opts?.len ?? genLength;
    const words = opts?.words ?? genWords;
    const separator = opts?.separator ?? genSeparator;
    const capitalize = opts?.capitalize ?? genCapitalize;
    const includeNumber = opts?.includeNumber ?? genIncludeNumber;
    const upper = opts?.upper ?? genUpper;
    const lower = opts?.lower ?? genLower;
    const digits = opts?.digits ?? genDigits;
    const symbols = opts?.symbols ?? genSymbols;
    const noAmbiguous = opts?.noAmbiguous ?? genNoAmbiguous;
    const safeLower = !upper && !lower && !digits && !symbols ? true : lower;

    const next =
      mode === "username"
        ? uKind === "alias"
          ? generatePlusEmailAlias(email, activeUrl)
          : generateRandomHandle()
        : mode === "passphrase"
          ? generatePassphrase({ words, separator, capitalize, includeNumber })
          : generatePassword({
              length: len,
              uppercase: upper,
              lowercase: safeLower,
              digits,
              symbols,
              excludeAmbiguous: noAmbiguous,
            });
    setGeneratedPw(next);
    pushGenHistory(next);

    if (opts?.persist && (mode === "password" || mode === "passphrase")) {
      void persistSettingsPatch({
        generator: {
          ...settings.generator,
          mode,
          length: len,
          words,
          separator,
          capitalize,
          includeNumber,
          uppercase: upper,
          lowercase: safeLower,
          digits,
          symbols,
          excludeAmbiguous: noAmbiguous,
        },
      });
    }
  };

  const notify = (text: string, variant: "info" | "danger" = "info") => {
    setFeedback({ text, variant });
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 3000);
  };

  const clearClipboardNow = async () => {
    setClipboardRemaining(0);
    try {
      await navigator.clipboard.writeText("");
      notify(t("vault.clipboardCleared"));
    } catch {
      // Ignorar si no tiene foco
    }
  };

  const copyText = (label: string, value: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value).catch(() => undefined);
    const secs = settings.clipboardClearSeconds;
    if (secs > 0) {
      setClipboardRemaining(secs);
      notify(t("vault.copiedClipboard", { label, seconds: secs }));
    } else {
      notify(`${label}: ${t("common.copied")}`);
    }
  };

  useEffect(() => {
    if (clipboardRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setClipboardRemaining((prev) => {
        if (prev <= 1) {
          void navigator.clipboard.writeText("").catch(() => undefined);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clipboardRemaining > 0]);

  const loadVaultState = async () => {
    const [status, loadedSettings] = (await Promise.all([
      browser.runtime.sendMessage({ type: "GET_STATUS" } satisfies ExtensionMessage),
      browser.runtime.sendMessage({ type: "GET_SETTINGS" } satisfies ExtensionMessage),
    ])) as [ExtensionStatusResponse, ExtensionSettings];

    const migrated = migrateExtensionSettings(loadedSettings);
    setSettings(migrated);
    setTheme(migrated.theme);
    setLocale(migrated.locale);
    setGenMode(migrated.generator.mode);
    setGenLength(migrated.generator.length);
    setGenWords(migrated.generator.words);
    setGenSeparator(migrated.generator.separator);
    setGenCapitalize(migrated.generator.capitalize);
    setGenIncludeNumber(migrated.generator.includeNumber);
    setGenUpper(migrated.generator.uppercase);
    setGenLower(migrated.generator.lowercase);
    setGenDigits(migrated.generator.digits);
    setGenSymbols(migrated.generator.symbols);
    setGenNoAmbiguous(migrated.generator.excludeAmbiguous);

    setUnlocked(status.unlocked);
    setHasAccount(status.hasAccount);
    setHasPin(Boolean(status.hasPin));
    setUsePinMode(Boolean(status.hasPin && status.hasAccount));
    setConnected(status.connected);
    setPendingSyncCount(status.pendingSyncCount ?? 0);
    setServerUrl(status.serverUrl || migrated.serverUrl || "http://localhost:3000");
    if (status.email) {
      setEmail(status.email);
    }

    if (!status.unlocked) {
      setAuthView(status.hasAccount ? "unlock" : "login");
    } else {
      const tabRes = (await browser.runtime.sendMessage({
        type: "GET_ACTIVE_WEB_TAB",
      } satisfies ExtensionMessage)) as { url?: string } | undefined;
      const url = tabRes?.url ?? "";
      setActiveUrl(url);
      const res = (await browser.runtime.sendMessage({
        type: "GET_MATCHES_FOR_URL",
        url,
      } satisfies ExtensionMessage)) as {
        matches: ExtensionCipherEntry[];
        all: ExtensionCipherEntry[];
      };
      setMatches(res.matches ?? []);
      setAllItems(res.all ?? []);
    }
  };

  useEffect(() => {
    void (async () => {
      await loadVaultState();
      try {
        const res = await browser.storage.local.get(LOCAL_STORAGE_KEYS.GENERATOR_HISTORY);
        const list = res[LOCAL_STORAGE_KEYS.GENERATOR_HISTORY] as GeneratorHistoryItem[] | undefined;
        if (Array.isArray(list)) setGenHistory(list);
      } catch {
        // Ignorar
      }
    })();

    const onStorageChange = (
      changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
      areaName: string,
    ) => {
      if (
        areaName === "local" &&
        (changes[LOCAL_STORAGE_KEYS.PIN_RECORD] || changes[LOCAL_STORAGE_KEYS.SETTINGS])
      ) {
        void loadVaultState();
      }
    };
    browser.storage.onChanged.addListener(onStorageChange);
    return () => {
      browser.storage.onChanged.removeListener(onStorageChange);
    };
  }, []);

  // Atajos de teclado dentro del popup (Ctrl+K o / para buscar, Escape para volver)
  useEffect(() => {
    if (!unlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSelectedItemId(null);
        setEditingItem(false);
        setAddingQuick(false);
        setTab("vault");
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if (e.key === "/" && !isTyping && !selectedItemId && !addingQuick) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "Escape") {
        if (confirmDelete) {
          setConfirmDelete(false);
        } else if (editingItem) {
          setEditingItem(false);
        } else if (addingQuick) {
          setAddingQuick(false);
        } else if (selectedItemId) {
          setSelectedItemId(null);
          setRevealPass(false);
          setRevealCard(false);
          setShowPassHistory(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlocked, confirmDelete, editingItem, addingQuick, selectedItemId]);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    const tick = async () => {
      const next: Record<string, TotpState> = {};
      for (const item of allItems) {
        const secret = item.data.login?.totpSecret;
        if (!secret) continue;
        try {
          const r = await generateTotpWithNext({ secret });
          next[item.id] = {
            code: r.code,
            nextCode: r.nextCode,
            remaining: r.remainingSeconds,
            period: r.period,
          };
        } catch {
          // Ignorar secreto mal formado
        }
      }
      if (active) setTotpMap(next);
    };
    void tick();
    const id = window.setInterval(() => void tick(), 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [unlocked, allItems]);

  const openPopout = () => {
    const popupUrl = `${browser.runtime.getURL("/popup.html")}?popout=1`;
    void browser.windows?.create?.({
      url: popupUrl,
      type: "popup",
      width: 416,
      height: 660,
    });
  };

  const canOpenSidePanel =
    typeof chrome !== "undefined" &&
    Boolean((chrome as unknown as { sidePanel?: { open?: unknown } }).sidePanel?.open);

  const openSidePanel = async () => {
    try {
      const sp = (
        chrome as unknown as { sidePanel?: { open: (opts: { windowId: number }) => Promise<void> } }
      ).sidePanel;
      if (!sp?.open) return;
      const win = await browser.windows.getLastFocused();
      if (win?.id !== undefined) {
        await sp.open({ windowId: win.id });
        window.close();
      }
    } catch {
      notify(isEn ? "Side panel unavailable in this window." : "Panel lateral no disponible aquí.", "danger");
    }
  };

  const handleImportQrBlob = async (blob: Blob) => {
    setCapturingQr(true);
    try {
      const uris = await decodeOtpUrisFromImageBlob(blob);
      if (uris.length === 0) {
        notify(t("auth2fa.qrNotFound"), "danger");
        return;
      }
      const res = (await browser.runtime.sendMessage({
        type: "IMPORT_OTP_URIS",
        uris,
        sourceUrl: activeUrl || undefined,
      } satisfies ExtensionMessage)) as CaptureQrResponse;
      if (res.captured > 0) {
        await loadVaultState();
        notify(t("auth2fa.qrCapturedToast", { count: res.captured }));
      } else {
        notify(t("auth2fa.qrNotFound"), "danger");
      }
    } finally {
      setCapturingQr(false);
    }
  };

  // Soporte Ctrl+V para pegar capturas de codigos QR directamente en la pestana 2FA
  useEffect(() => {
    if (!unlocked || tab !== "totp") return;
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find((i) => i.type.startsWith("image/"));
      const blob = imgItem?.getAsFile();
      if (blob) {
        e.preventDefault();
        void handleImportQrBlob(blob);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [unlocked, tab, activeUrl]);

  const resetFormFields = () => {
    setQuickName("");
    setQuickUser("");
    setQuickPass("");
    setQuickUris([""]);
    setQuickTotp("");
    setQuickNotes("");
    setQuickCustomFields([]);
    setQuickCardHolder("");
    setQuickCardNumber("");
    setQuickCardBrand("");
    setQuickCardMonth("01");
    setQuickCardYear("2028");
    setQuickCardCvv("");
    setQuickIdFirst("");
    setQuickIdLast("");
    setQuickIdEmail("");
    setQuickIdPhone("");
    setQuickIdCompany("");
    setQuickIdAddress("");
    setQuickIdCity("");
    setQuickIdPostal("");
    setQuickIdCountry("");
    setQuickIdTaxId("");
  };

  const openQuickAdd = () => {
    resetFormFields();
    let defaultHost = "";
    try {
      if (activeUrl.startsWith("http")) {
        defaultHost = new URL(activeUrl).hostname.replace(/^www\./, "");
      }
    } catch {
      defaultHost = "";
    }
    setSelectedItemId(null);
    setEditingItem(false);
    setConfirmDelete(false);
    setQuickType("login");
    setQuickName(defaultHost);
    setQuickUris([activeUrl.startsWith("http") ? activeUrl : ""]);
    setQuickUser(email);
    setQuickPass(
      generatePassword({
        length: settings.generator.length,
        uppercase: settings.generator.uppercase,
        lowercase: settings.generator.lowercase,
        digits: settings.generator.digits,
        symbols: settings.generator.symbols,
        excludeAmbiguous: settings.generator.excludeAmbiguous,
      }),
    );
    setQuickIdEmail(email);
    setAddingQuick(true);
  };

  const openEditSelected = (item: ExtensionCipherEntry) => {
    resetFormFields();
    setQuickType(item.type);
    setQuickName(item.data.name);
    setQuickNotes(item.data.notes ?? "");
    setQuickCustomFields(
      (item.data.customFields ?? []).map((f) => ({
        name: f.name,
        value: f.value,
        type: f.type,
      })),
    );
    if (item.data.login) {
      setQuickUser(item.data.login.username ?? "");
      setQuickPass(item.data.login.password ?? "");
      setQuickUris(
        item.data.login.uris.length > 0 ? item.data.login.uris.map((u) => u.uri) : [""],
      );
      setQuickTotp(item.data.login.totpSecret ?? "");
    }
    if (item.data.card) {
      setQuickCardHolder(item.data.card.cardholderName ?? "");
      setQuickCardNumber(item.data.card.number ?? "");
      setQuickCardBrand(item.data.card.brand ?? "");
      setQuickCardMonth(item.data.card.expMonth ?? "01");
      setQuickCardYear(item.data.card.expYear ?? "2028");
      setQuickCardCvv(item.data.card.code ?? "");
    }
    if (item.data.identity) {
      setQuickIdFirst(item.data.identity.firstName ?? "");
      setQuickIdLast(item.data.identity.lastName ?? "");
      setQuickIdEmail(item.data.identity.email ?? "");
      setQuickIdPhone(item.data.identity.phone ?? "");
      setQuickIdCompany(item.data.identity.company ?? "");
      setQuickIdAddress(item.data.identity.address1 ?? "");
      setQuickIdCity(item.data.identity.city ?? "");
      setQuickIdPostal(item.data.identity.postalCode ?? "");
      setQuickIdCountry(item.data.identity.country ?? "");
      setQuickIdTaxId(item.data.identity.taxId ?? "");
    }
    setConfirmDelete(false);
    setEditingItem(true);
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    const cleanUris = quickUris
      .map((u) => u.trim())
      .filter(Boolean)
      .map((uri) => ({ uri, match: "domain" as const }));
    const res = (await browser.runtime.sendMessage({
      type: "CREATE_ENTRY",
      entryType: quickType,
      name: quickName.trim(),
      username: quickUser.trim(),
      password: quickPass,
      uris: cleanUris,
      totpSecret: quickTotp.trim() || undefined,
      notes: quickNotes.trim(),
      customFields: quickCustomFields.filter((f) => f.name.trim().length > 0),
      card:
        quickType === "card"
          ? {
              cardholderName: quickCardHolder.trim(),
              number: quickCardNumber.trim(),
              brand: quickCardBrand.trim() || undefined,
              expMonth: quickCardMonth.trim(),
              expYear: quickCardYear.trim(),
              code: quickCardCvv.trim(),
            }
          : undefined,
      identity:
        quickType === "identity"
          ? {
              firstName: quickIdFirst.trim(),
              lastName: quickIdLast.trim(),
              email: quickIdEmail.trim(),
              phone: quickIdPhone.trim(),
              company: quickIdCompany.trim(),
              address1: quickIdAddress.trim(),
              city: quickIdCity.trim(),
              postalCode: quickIdPostal.trim(),
              country: quickIdCountry.trim(),
              taxId: quickIdTaxId.trim(),
            }
          : undefined,
    } satisfies ExtensionMessage)) as { ok: boolean };
    if (res.ok) {
      setAddingQuick(false);
      await loadVaultState();
      notify(t("vault.savedToast"));
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemId || !quickName.trim()) return;
    const cleanUris = quickUris
      .map((u) => u.trim())
      .filter(Boolean)
      .map((uri) => ({ uri, match: "domain" as const }));
    const res = (await browser.runtime.sendMessage({
      type: "UPDATE_ENTRY",
      entryId: selectedItemId,
      name: quickName.trim(),
      username: quickUser.trim(),
      password: quickPass,
      uris: quickType === "login" ? cleanUris : undefined,
      totpSecret: quickType === "login" ? quickTotp.trim() : undefined,
      notes: quickNotes,
      customFields: quickCustomFields.filter((f) => f.name.trim().length > 0),
      card:
        quickType === "card"
          ? {
              cardholderName: quickCardHolder.trim(),
              number: quickCardNumber.trim(),
              brand: quickCardBrand.trim() || undefined,
              expMonth: quickCardMonth.trim(),
              expYear: quickCardYear.trim(),
              code: quickCardCvv.trim(),
            }
          : undefined,
      identity:
        quickType === "identity"
          ? {
              firstName: quickIdFirst.trim(),
              lastName: quickIdLast.trim(),
              email: quickIdEmail.trim(),
              phone: quickIdPhone.trim(),
              company: quickIdCompany.trim(),
              address1: quickIdAddress.trim(),
              city: quickIdCity.trim(),
              postalCode: quickIdPostal.trim(),
              country: quickIdCountry.trim(),
              taxId: quickIdTaxId.trim(),
            }
          : undefined,
    } satisfies ExtensionMessage)) as { ok: boolean };
    if (res.ok) {
      setEditingItem(false);
      await loadVaultState();
      notify(t("vault.savedToast"));
    }
  };

  const handleToggleFavorite = async (entryId: string) => {
    await browser.runtime.sendMessage({
      type: "TOGGLE_FAVORITE",
      entryId,
    } satisfies ExtensionMessage);
    await loadVaultState();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authView === "unlock" && usePinMode) {
      if (!pinInput.trim()) return;
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = (await browser.runtime.sendMessage({
          type: "UNLOCK_WITH_PIN",
          pin: pinInput.trim(),
        } satisfies ExtensionMessage)) as AuthActionResponse;
        if (!res.ok) {
          if (res.pinWiped) {
            setHasPin(false);
            setUsePinMode(false);
          }
          setAuthError(res.error || (isEn ? "Invalid PIN." : "PIN incorrecto."));
          setPinInput("");
          return;
        }
        setPinInput("");
        await loadVaultState();
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    if (!email.trim() || !masterPassword.trim()) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = (await browser.runtime.sendMessage(
        authView === "register"
          ? ({
              type: "REGISTER_VAULT",
              email: email.trim(),
              name: name.trim() || email.trim().split("@")[0]!,
              masterPassword,
              serverUrl: serverUrl.trim(),
            } satisfies ExtensionMessage)
          : ({
              type: "LOGIN_OR_UNLOCK",
              email: email.trim(),
              masterPassword,
              serverUrl: serverUrl.trim(),
              twoFactorCode: twoFactorCode.trim() || undefined,
            } satisfies ExtensionMessage),
      )) as AuthActionResponse;

      if (!res.ok) {
        if (res.requires2fa) setRequires2fa(true);
        setAuthError(res.error || t("auth.wrongPassword"));
        return;
      }

      setMasterPassword("");
      setTwoFactorCode("");
      setRequires2fa(false);
      setTab("vault");
      await loadVaultState();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await browser.runtime.sendMessage({ type: "SIGN_OUT" } satisfies ExtensionMessage);
    setUnlocked(false);
    setHasAccount(false);
    setHasPin(false);
    setUsePinMode(false);
    setEmail("");
    setMasterPassword("");
    setPinInput("");
    setAllItems([]);
    setMatches([]);
    setSelectedItemId(null);
    setEditingItem(false);
    setAddingQuick(false);
    setConfirmDelete(false);
    setQuery("");
    setTypeFilter("all");
    setHealthOnly(false);
    setTab("vault");
    setAuthView("login");
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: "SYNC_VAULT",
      } satisfies ExtensionMessage)) as { ok: boolean; count: number };
      if (res.ok) {
        await loadVaultState();
        notify(isEn ? "Vault synced." : "Bóveda sincronizada.");
      } else {
        notify(isEn ? "Offline encrypted mode." : "Modo local cifrado.", "danger");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleFill = async (entryId: string) => {
    const res = (await browser.runtime.sendMessage({
      type: "FILL_ACTIVE_TAB",
      entryId,
    } satisfies ExtensionMessage)) as FillActionResponse;
    if (res.ok && res.filled) {
      notify(t("ext.filledToast"));
    } else {
      notify(
        res.error ||
          (isEn
            ? "No fillable fields detected on this tab."
            : "No se detectaron campos rellenables en esta pestaña."),
        "danger",
      );
    }
  };

  const handleFillTotp = async (entryId: string) => {
    const res = (await browser.runtime.sendMessage({
      type: "FILL_ACTIVE_TAB_TOTP",
      entryId,
    } satisfies ExtensionMessage)) as FillActionResponse;
    if (res.code && !res.filled) {
      copyText("2FA", res.code);
    } else if (res.ok && res.filled) {
      notify(t("ext.filledToast"));
    } else {
      notify(
        res.error || (isEn ? "Could not fill 2FA code." : "No se pudo rellenar el código 2FA."),
        "danger",
      );
    }
  };

  const handleCapturePageQr = async () => {
    setCapturingQr(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: "CAPTURE_PAGE_QR",
      } satisfies ExtensionMessage)) as CaptureQrResponse;
      if (res.captured > 0) {
        await loadVaultState();
        notify(t("auth2fa.captureSuccess"));
      } else {
        notify(t("auth2fa.captureNotFound"), "danger");
      }
    } finally {
      setCapturingQr(false);
    }
  };

  // Calculo de contraseñas reutilizadas y salud global de la boveda
  const passwordCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allItems) {
      const pw = item.data.login?.password;
      if (pw) {
        counts.set(pw, (counts.get(pw) ?? 0) + 1);
      }
    }
    return counts;
  }, [allItems]);

  const healthIssueIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of allItems) {
      if (!item.data.login) continue;
      const pw = item.data.login.password;
      const weak = Boolean(pw && evaluatePasswordStrength(pw).score <= 1);
      const reused = Boolean(pw && (passwordCounts.get(pw) ?? 0) > 1);
      const http = item.data.login.uris.some((u) => isInsecureUrl(u.uri));
      if (weak || reused || http) {
        ids.add(item.id);
      }
    }
    return ids;
  }, [allItems, passwordCounts]);

  const activeHostInfo = useMemo(() => getDisplayHost(activeUrl), [activeUrl]);

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((i) => {
      if (healthOnly && !healthIssueIds.has(i.id)) return false;
      if (typeFilter !== "all" && i.type !== typeFilter) return false;
      if (!q) return true;
      return (
        i.data.name.toLowerCase().includes(q) ||
        (i.data.login?.username.toLowerCase().includes(q) ?? false) ||
        (i.data.login?.uris.some((u) => u.uri.toLowerCase().includes(q)) ?? false) ||
        (i.data.identity?.email.toLowerCase().includes(q) ?? false) ||
        (i.data.identity?.firstName.toLowerCase().includes(q) ?? false) ||
        (i.data.identity?.lastName.toLowerCase().includes(q) ?? false) ||
        (i.data.card?.cardholderName.toLowerCase().includes(q) ?? false) ||
        i.data.notes.toLowerCase().includes(q)
      );
    });
  }, [allItems, query, typeFilter, healthOnly, healthIssueIds]);

  const favorites = useMemo(() => filteredAll.filter((i) => i.favorite), [filteredAll]);
  const totpItems = useMemo(
    () => filteredAll.filter((i) => Boolean(i.data.login?.totpSecret)),
    [filteredAll],
  );
  const selectedItem = useMemo(
    () => allItems.find((i) => i.id === selectedItemId) ?? null,
    [allItems, selectedItemId],
  );

  const selectedHealthWarnings = useMemo(() => {
    if (!selectedItem?.data.login) return [];
    const warnings: string[] = [];
    const pw = selectedItem.data.login.password;
    if (pw) {
      if (evaluatePasswordStrength(pw).score <= 1) {
        warnings.push(t("health.badgeWeak"));
      }
      if ((passwordCounts.get(pw) ?? 0) > 1) {
        warnings.push(t("health.badgeReused"));
      }
    }
    if (selectedItem.data.login.uris.some((u) => isInsecureUrl(u.uri))) {
      warnings.push("HTTP");
    }
    return warnings;
  }, [selectedItem, passwordCounts, locale]);

  const renderEntryFormFields = () => (
    <>
      <Input
        compact
        label={t("vault.name")}
        value={quickName}
        onChange={(e) => setQuickName(e.target.value)}
        required
      />
      {quickType === "login" && (
        <>
          <Input
            compact
            label={t("vault.username")}
            value={quickUser}
            onChange={(e) => setQuickUser(e.target.value)}
          />
          <PasswordField
            label={t("vault.password")}
            value={quickPass}
            showStrength
            onChange={(e) => setQuickPass(e.target.value)}
            onGenerate={() =>
              setQuickPass(
                generatePassword({
                  length: settings.generator.length,
                  uppercase: settings.generator.uppercase,
                  lowercase: settings.generator.lowercase,
                  digits: settings.generator.digits,
                  symbols: settings.generator.symbols,
                  excludeAmbiguous: settings.generator.excludeAmbiguous,
                }),
              )
            }
          />
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-text">{t("vault.websites")}</span>
              <button
                type="button"
                onClick={() => setQuickUris((prev) => [...prev, ""])}
                className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
              >
                + URL
              </button>
            </div>
            {quickUris.map((uri, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  value={uri}
                  onChange={(e) => {
                    const next = [...quickUris];
                    next[idx] = e.target.value;
                    setQuickUris(next);
                  }}
                  placeholder="https://..."
                  className="h-8 flex-1 rounded-control border border-border bg-bg px-2.5 text-[12.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
                />
                {quickUris.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuickUris((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-danger cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Input
            compact
            label="2FA TOTP (Base32 / otpauth://)"
            value={quickTotp}
            onChange={(e) => setQuickTotp(e.target.value)}
            placeholder="JBSWY3DPEHPK3PXP"
          />
        </>
      )}

      {quickType === "card" && (
        <>
          <Input
            compact
            label={isEn ? "Cardholder name" : "Titular"}
            value={quickCardHolder}
            onChange={(e) => setQuickCardHolder(e.target.value)}
          />
          <Input
            compact
            label={isEn ? "Number" : "Número de tarjeta"}
            value={quickCardNumber}
            onChange={(e) => setQuickCardNumber(e.target.value)}
          />
          <div className="grid grid-cols-3 gap-2">
            <Input
              compact
              label={isEn ? "Month" : "Mes"}
              value={quickCardMonth}
              onChange={(e) => setQuickCardMonth(e.target.value)}
            />
            <Input
              compact
              label={isEn ? "Year" : "Año"}
              value={quickCardYear}
              onChange={(e) => setQuickCardYear(e.target.value)}
            />
            <Input
              compact
              label="CVV"
              value={quickCardCvv}
              onChange={(e) => setQuickCardCvv(e.target.value)}
            />
          </div>
        </>
      )}

      {quickType === "identity" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Input
              compact
              label={t("vault.firstName")}
              value={quickIdFirst}
              onChange={(e) => setQuickIdFirst(e.target.value)}
            />
            <Input
              compact
              label={t("vault.lastName")}
              value={quickIdLast}
              onChange={(e) => setQuickIdLast(e.target.value)}
            />
          </div>
          <Input
            compact
            label={t("auth.email")}
            type="email"
            value={quickIdEmail}
            onChange={(e) => setQuickIdEmail(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              compact
              label={t("vault.phone")}
              value={quickIdPhone}
              onChange={(e) => setQuickIdPhone(e.target.value)}
            />
            <Input
              compact
              label={t("vault.company")}
              value={quickIdCompany}
              onChange={(e) => setQuickIdCompany(e.target.value)}
            />
          </div>
          <Input
            compact
            label={isEn ? "Address" : "Dirección"}
            value={quickIdAddress}
            onChange={(e) => setQuickIdAddress(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              compact
              label={isEn ? "City" : "Ciudad"}
              value={quickIdCity}
              onChange={(e) => setQuickIdCity(e.target.value)}
            />
            <Input
              compact
              label={isEn ? "Postal code" : "Código postal"}
              value={quickIdPostal}
              onChange={(e) => setQuickIdPostal(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              compact
              label={isEn ? "Country" : "País"}
              value={quickIdCountry}
              onChange={(e) => setQuickIdCountry(e.target.value)}
            />
            <Input
              compact
              label={isEn ? "Tax ID / NIF" : "NIF / CIF"}
              value={quickIdTaxId}
              onChange={(e) => setQuickIdTaxId(e.target.value)}
            />
          </div>
        </>
      )}

      {/* Campos personalizados */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-text">{t("vault.customFields")}</span>
          <button
            type="button"
            onClick={() =>
              setQuickCustomFields((prev) => [...prev, { name: "", value: "", type: "text" }])
            }
            className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
          >
            + {isEn ? "Field" : "Campo"}
          </button>
        </div>
        {quickCustomFields.map((field, idx) => (
          <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
            <input
              value={field.name}
              onChange={(e) => {
                const next = [...quickCustomFields];
                next[idx] = { ...field, name: e.target.value };
                setQuickCustomFields(next);
              }}
              placeholder={isEn ? "Name" : "Nombre"}
              className="h-8 rounded-control border border-border bg-bg px-2 text-[12px] text-text"
            />
            <input
              type={field.type === "hidden" ? "password" : "text"}
              value={field.value}
              onChange={(e) => {
                const next = [...quickCustomFields];
                next[idx] = { ...field, value: e.target.value };
                setQuickCustomFields(next);
              }}
              placeholder={isEn ? "Value" : "Valor"}
              className="h-8 rounded-control border border-border bg-bg px-2 text-[12px] text-text"
            />
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title={field.type === "hidden" ? "Texto visible" : "Oculto"}
                onClick={() => {
                  const next = [...quickCustomFields];
                  next[idx] = { ...field, type: field.type === "hidden" ? "text" : "hidden" };
                  setQuickCustomFields(next);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised cursor-pointer"
              >
                {field.type === "hidden" ? (
                  <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                ) : (
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                )}
              </button>
              <button
                type="button"
                onClick={() => setQuickCustomFields((prev) => prev.filter((_, i) => i !== idx))}
                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:text-danger cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <Textarea
        label={t("vault.notes")}
        value={quickNotes}
        onChange={(e) => setQuickNotes(e.target.value)}
        className="min-h-[56px]"
      />
    </>
  );

  // =========================================================================
  // PANTALLA DE ACCESO / DESBLOQUEO (Arquitectura de precision Klaveo + PIN)
  // =========================================================================
  if (!unlocked) {
    return (
      <div className="flex h-full w-full min-w-0 flex-col bg-bg text-text overflow-y-auto overflow-x-hidden">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#264236] border-t-2 border-t-[#FFD400] bg-[#15271F] px-3 text-[#E4EEE8]">
          <KlaveoLogo
            size={20}
            showWordmark
            wordmarkClassName="text-[#FFFFFF] font-semibold tracking-tight text-[15px]"
          />
          <div className="flex items-center gap-1 shrink-0">
            <LocaleToggle
              locale={locale}
              onChange={(l) => void persistSettingsPatch({ locale: l })}
            />
            <ThemeToggle
              theme={theme}
              onChange={(th) => void persistSettingsPatch({ theme: th })}
              locale={locale}
              compact
            />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-between p-4">
          <div className="flex flex-col gap-3">
            {/* Emblema arquitectonico de boveda sellada */}
            <div className="klaveo-vault-card flex items-center justify-between gap-3 rounded-panel px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-[#FFD400]/40 bg-[#0F1D17] text-[#FFD400]">
                  <Lock className="h-4 w-4" strokeWidth={1.8} />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-[#FFD400]">
                    Zero-Knowledge Vault
                  </div>
                  <div className="truncate text-[12px] text-[#C5D6CC]">
                    {authView === "unlock" && email
                      ? email
                      : isEn
                        ? "Local Argon2id + AES-256-GCM"
                        : "Cifrado local Argon2id + AES-256-GCM"}
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-pill border border-[#2E8B62]/60 bg-[#2E8B62]/20 px-2 py-0.5 font-mono text-[10px] text-[#7CCBA2]">
                v2
              </span>
            </div>

            <div className="rounded-panel border border-border bg-surface p-4 shadow-panel">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-[16px] font-semibold tracking-tight text-text">
                  {authView === "unlock"
                    ? t("auth.unlockTitle")
                    : authView === "register"
                      ? t("auth.createAccount")
                      : t("auth.loginTitle")}
                </h1>
                {authView === "unlock" && hasPin && (
                  <span className="rounded-pill border border-border bg-bg px-2 py-0.5 font-mono text-[10px] text-accent">
                    {usePinMode ? "PIN" : "KDF"}
                  </span>
                )}
              </div>

            {authError && (
              <div className="mt-3">
                <Banner variant="danger">{authError}</Banner>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="mt-3 flex flex-col gap-3">
              {authView !== "unlock" && (
                <Input
                  compact
                  label={t("auth.email")}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  required
                />
              )}

              {authView === "register" && (
                <Input
                  compact
                  label={t("vault.name")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              )}

              {authView === "unlock" && usePinMode && hasPin ? (
                <PasswordField
                  label={isEn ? "Unlock PIN" : "PIN de desbloqueo"}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  autoComplete="off"
                  autoFocus
                  required
                />
              ) : (
                <PasswordField
                  label={t("auth.masterPassword")}
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  autoComplete={authView === "register" ? "new-password" : "current-password"}
                  autoFocus={authView === "unlock"}
                  showStrength={authView === "register"}
                  required
                />
              )}

              {requires2fa && (
                <Input
                  compact
                  label={t("auth.twoFactorCode")}
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  placeholder="123456"
                  required
                />
              )}

              {authView !== "unlock" && (
                <Input
                  compact
                  label={t("ext.serverUrl")}
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                />
              )}

              <Button type="submit" loading={authLoading} className="w-full">
                {authView === "unlock"
                  ? t("auth.unlock")
                  : authView === "register"
                    ? t("auth.createAccount")
                    : t("auth.signIn")}
              </Button>
            </form>

            {authView === "unlock" && hasPin && (
              <div className="mt-2.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setUsePinMode((v) => !v);
                  }}
                  className="text-[12px] text-accent hover:underline cursor-pointer"
                >
                  {usePinMode
                    ? isEn
                      ? "Unlock with master password instead"
                      : "Desbloquear con contraseña maestra"
                    : isEn
                      ? "Unlock with quick PIN"
                      : "Desbloquear con PIN rápido"}
                </button>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-[12px]">
              {authView === "unlock" ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-muted hover:text-danger cursor-pointer"
                >
                  {t("auth.signOut")}
                </button>
              ) : authView === "login" ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setAuthView("register");
                  }}
                  className="text-accent hover:underline cursor-pointer"
                >
                  {t("auth.createAccount")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setAuthView("login");
                  }}
                  className="text-accent hover:underline cursor-pointer"
                >
                  {t("auth.signIn")}
                </button>
              )}

              {hasAccount && authView !== "unlock" && (
                <button
                  type="button"
                  onClick={() => setAuthView("unlock")}
                  className="text-muted hover:text-text cursor-pointer"
                >
                  {t("auth.unlock")}
                </button>
              )}
            </div>
          </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-caption">
            <span>Argon2id · AES-256-GCM v2</span>
            <button
              type="button"
              onClick={() => void browser.runtime.openOptionsPage()}
              className="text-accent hover:underline cursor-pointer"
            >
              {t("ext.options")}
            </button>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // BOVEDA DESBLOQUEADA (Estructura exacta de la extension Bitwarden)
  // =========================================================================
  return (
    <div className="flex h-full w-full min-w-0 flex-col bg-bg text-text overflow-x-hidden">
      {/* Cabecera superior fija verde bosque con linea dorada de precision Klaveo */}
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-[#264236] border-t-2 border-t-[#FFD400] bg-[#15271F] px-2.5 text-[#E4EEE8]">
        {selectedItem || addingQuick ? (
          <div className="flex flex-1 min-w-0 items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedItemId(null);
                setEditingItem(false);
                setAddingQuick(false);
                setConfirmDelete(false);
                setShowPassHistory(false);
                setRevealPass(false);
                setRevealCard(false);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-control px-2 py-1 text-[12.5px] font-medium text-[#E4EEE8] hover:bg-[#1B3228] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.6} />
              <span>{isEn ? "Back" : "Volver"}</span>
            </button>
            <span className="min-w-0 truncate text-[13px] font-semibold">
              {addingQuick
                ? t("vault.newItem")
                : editingItem
                  ? isEn
                    ? "Edit item"
                    : "Editar elemento"
                  : selectedItem?.data.name}
            </span>
            {selectedItem && !editingItem ? (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  title={isEn ? "Favorite" : "Favorito"}
                  onClick={() => void handleToggleFavorite(selectedItem.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-control hover:bg-[#1B3228] cursor-pointer"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${selectedItem.favorite ? "fill-[#FFD400] text-[#FFD400]" : "text-[#93AB9D]"}`}
                    strokeWidth={1.6}
                  />
                </button>
                <button
                  type="button"
                  title={isEn ? "Edit" : "Editar"}
                  onClick={() => openEditSelected(selectedItem)}
                  className="flex h-7 w-7 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-white cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              </div>
            ) : (
              <div className="w-8 shrink-0" />
            )}
          </div>
        ) : (
          <>
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#93AB9D]"
                strokeWidth={1.6}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredAll.length > 0) {
                    e.preventDefault();
                    setSelectedItemId(filteredAll[0]!.id);
                  }
                }}
                placeholder={t("vault.searchPlaceholder")}
                className="h-8 w-full min-w-0 rounded-control border border-[#264236] bg-[#0F1D17] pl-8 pr-2 text-[12.5px] text-[#E4EEE8] placeholder:text-[#93AB9D] focus:border-[#FFD400]/70 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={openQuickAdd}
              aria-label={t("vault.newItem")}
              title={t("vault.newItem")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-[#2E8B62] text-white hover:bg-[#37A173] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
            </button>
            {canOpenSidePanel && (
              <button
                type="button"
                onClick={() => void openSidePanel()}
                aria-label={isEn ? "Open in side panel" : "Abrir en panel lateral"}
                title={isEn ? "Open in side panel" : "Abrir en panel lateral persistente"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#FFD400] cursor-pointer"
              >
                <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            )}
            <button
              type="button"
              onClick={openPopout}
              aria-label={isEn ? "Pop out window" : "Abrir en ventana"}
              title={isEn ? "Pop out window" : "Abrir en ventana independiente"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-white cursor-pointer"
            >
              <SquareArrowOutUpRight className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={async () => {
                await browser.runtime.sendMessage({ type: "LOCK_VAULT" } satisfies ExtensionMessage);
                await loadVaultState();
              }}
              aria-label={t("vault.lock")}
              title={t("vault.lock")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-white cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </>
        )}
      </header>

      {/* Franja contextual del sitio activo (TLS + dominio + contador) */}
      {!selectedItem && !addingQuick && tab === "vault" && activeHostInfo.isWeb && (
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface/80 px-3 py-1.5 text-[11px]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {activeHostInfo.isHttps ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.8} />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" strokeWidth={1.8} />
            )}
            <span className="truncate font-mono text-[11.5px] font-medium text-text">
              {activeHostInfo.host}
            </span>
          </span>
          <span
            className={`shrink-0 rounded-pill border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              matches.length > 0
                ? "border-primary/40 bg-primary/15 text-accent"
                : "border-border bg-bg text-muted"
            }`}
          >
            {matches.length} {isEn ? "match" : matches.length === 1 ? "acceso" : "accesos"}
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 border-b border-border px-3 py-1.5 text-[12px] ${
            feedback.variant === "danger"
              ? "klaveo-alert-danger text-danger"
              : "bg-raised text-accent"
          }`}
        >
          {feedback.variant === "danger" ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          )}
          <span className="truncate">{feedback.text}</span>
        </div>
      )}

      {clipboardRemaining > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-1 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-accent" strokeWidth={1.7} />
            {t("vault.clipboardCountdown", { seconds: clipboardRemaining })}
          </span>
          <button
            type="button"
            onClick={() => void clearClipboardNow()}
            className="font-medium text-accent hover:underline cursor-pointer"
          >
            {t("vault.clearClipboardNow")}
          </button>
        </div>
      )}

      {/* Contenido principal desplazable */}
      <main className="flex-1 overflow-y-auto overflow-x-hidden p-3">
        <div className="mx-auto w-full max-w-2xl">
        {/* 1. FORMULARIO DE ALTA RAPIDA (Acceso, Tarjeta, Identidad o Nota) */}
        {addingQuick ? (
          <div className="rounded-panel border border-border bg-surface p-3.5 shadow-panel">
            <div className="mb-3 grid grid-cols-4 gap-1 rounded-control border border-border bg-bg p-0.5">
              {(
                [
                  { id: "login", label: isEn ? "Login" : "Acceso", icon: KeyRound },
                  { id: "card", label: isEn ? "Card" : "Tarjeta", icon: CreditCard },
                  { id: "identity", label: isEn ? "ID" : "Ident.", icon: IdCard },
                  { id: "note", label: isEn ? "Note" : "Nota", icon: FileText },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuickType(opt.id)}
                    className={`flex h-7 items-center justify-center gap-1 rounded-control text-[11px] font-medium cursor-pointer ${
                      quickType === opt.id ? "bg-primary text-white" : "text-muted hover:text-text"
                    }`}
                  >
                    <Icon className="h-3 w-3" strokeWidth={1.6} />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleQuickCreate} className="flex flex-col gap-2.5">
              {renderEntryFormFields()}
              <div className="mt-1 flex justify-end gap-2">
                <Button size="compact" variant="secondary" onClick={() => setAddingQuick(false)}>
                  {t("common.cancel")}
                </Button>
                <Button size="compact" type="submit">
                  {t("common.save")}
                </Button>
              </div>
            </form>
          </div>
        ) : selectedItem ? (
          /* 2. VISTA DE DETALLE / EDICION DE ELEMENTO */
          editingItem ? (
            <form
              onSubmit={handleSaveEdit}
              className="flex flex-col gap-2.5 rounded-panel border border-border bg-surface p-3.5"
            >
              {renderEntryFormFields()}
              <div className="flex justify-end gap-2 pt-1">
                <Button size="compact" variant="secondary" onClick={() => setEditingItem(false)}>
                  {t("common.cancel")}
                </Button>
                <Button size="compact" type="submit">
                  {t("common.save")}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 rounded-panel border border-border bg-surface p-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BitwardenCipherAvatar
                    name={selectedItem.data.name}
                    type={selectedItem.type}
                    uri={settings.showSiteIcons ? selectedItem.data.login?.uris[0]?.uri : undefined}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-text">
                      {selectedItem.data.name}
                    </div>
                    <div className="truncate text-caption">
                      {selectedItem.data.login?.username ||
                        selectedItem.data.card?.cardholderName ||
                        (selectedItem.data.identity
                          ? [selectedItem.data.identity.firstName, selectedItem.data.identity.lastName]
                              .filter(Boolean)
                              .join(" ") || selectedItem.data.identity.email
                          : selectedItem.type)}
                    </div>
                  </div>
                </div>
                {(selectedItem.type === "login" ||
                  selectedItem.type === "card" ||
                  selectedItem.type === "identity") && (
                  <Button size="compact" onClick={() => void handleFill(selectedItem.id)}>
                    {t("ext.fill")}
                  </Button>
                )}
              </div>

              {selectedHealthWarnings.length > 0 && (
                <div className="klaveo-alert-warning flex flex-wrap items-center gap-1.5 rounded-card border px-3 py-2 text-[11.5px] text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  <span>{isEn ? "Security notice:" : "Aviso de seguridad:"}</span>
                  {selectedHealthWarnings.map((w) => (
                    <span
                      key={w}
                      className="rounded-pill border border-warning px-2 py-0.5 text-[10.5px] font-semibold"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}

              {selectedItem.data.login && (
                <div className="divide-y divide-border rounded-panel border border-border bg-surface overflow-hidden">
                  {selectedItem.data.login.username && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[11px] text-muted">{t("vault.username")}</div>
                        <div className="truncate text-[13px] text-text">
                          {selectedItem.data.login.username}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(t("vault.username"), selectedItem.data.login!.username)}
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  )}

                  {selectedItem.data.login.password && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-muted">{t("vault.password")}</div>
                        <div className="truncate font-mono text-[13px] text-text">
                          {revealPass
                            ? renderColorizedSecret(selectedItem.data.login.password)
                            : "••••••••••••••"}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setRevealPass((v) => !v)}
                          className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                        >
                          {revealPass ? (
                            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                          ) : (
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(t("vault.password"), selectedItem.data.login!.password)}
                          className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedItem.data.login.totpSecret && totpMap[selectedItem.id] && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <TotpRing
                          remainingSeconds={totpMap[selectedItem.id]!.remaining}
                          period={totpMap[selectedItem.id]!.period}
                          size={30}
                        />
                        <div>
                          <div className="text-[11px] text-muted">2FA TOTP</div>
                          <div className="font-mono text-[15px] font-semibold tracking-widest text-accent">
                            {totpMap[selectedItem.id]!.code.slice(0, 3)}{" "}
                            {totpMap[selectedItem.id]!.code.slice(3)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleFillTotp(selectedItem.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-control text-accent hover:bg-raised cursor-pointer"
                          title={t("ext.fill")}
                        >
                          <SendHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText("2FA", totpMap[selectedItem.id]!.code)}
                          className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedItem.data.login.uris.map((u, idx) => (
                    <div key={`${u.uri}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[11px] text-muted">
                          {t("vault.website")} {selectedItem.data.login!.uris.length > 1 ? `#${idx + 1}` : ""}
                        </div>
                        <div className="truncate text-[12px] text-accent">{u.uri}</div>
                      </div>
                      <a
                        href={u.uri.startsWith("http") ? u.uri : `https://${u.uri}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text"
                      >
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </a>
                    </div>
                  ))}
                </div>
              )}

              {selectedItem.data.card && (
                <div className="flex flex-col gap-2.5">
                  {/* Tarjeta visual estilo hardware Klaveo */}
                  <div className="klaveo-vault-card rounded-panel p-4 shadow-panel">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-6 w-9 items-center justify-center rounded border border-[#FFD400]/50 bg-[#FFD400]/15">
                        <span className="h-3 w-5 rounded-sm border border-[#FFD400]/70" />
                      </span>
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#FFD400]">
                        {selectedItem.data.card.brand || "CARD"}
                      </span>
                    </div>
                    <div className="mt-4 font-mono text-[15px] font-semibold tracking-widest text-white">
                      {revealCard
                        ? selectedItem.data.card.number.replace(/(\d{4})(?=\d)/g, "$1 ")
                        : maskCardNumber(selectedItem.data.card.number)}
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="text-[9.5px] uppercase tracking-wider text-[#93AB9D]">
                          {isEn ? "Cardholder" : "Titular"}
                        </div>
                        <div className="truncate font-medium text-[#E4EEE8]">
                          {selectedItem.data.card.cardholderName || "—"}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-end gap-3 font-mono">
                        <div>
                          <div className="text-[9.5px] uppercase tracking-wider text-[#93AB9D]">
                            {isEn ? "Exp" : "Cad"}
                          </div>
                          <div className="text-[#E4EEE8]">
                            {selectedItem.data.card.expMonth}/{selectedItem.data.card.expYear}
                          </div>
                        </div>
                        <div>
                          <div className="text-[9.5px] uppercase tracking-wider text-[#93AB9D]">CVV</div>
                          <div className="text-[#FFD400]">
                            {revealCard ? selectedItem.data.card.code : "•••"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="compact"
                      variant="secondary"
                      className="flex-1"
                      onClick={() => setRevealCard((v) => !v)}
                    >
                      {revealCard ? (
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                      ) : (
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                      )}
                      {revealCard ? (isEn ? "Hide" : "Ocultar") : isEn ? "Reveal" : "Mostrar"}
                    </Button>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => copyText("Tarjeta", selectedItem.data.card!.number)}
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                      {isEn ? "Number" : "Número"}
                    </Button>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => copyText("CVV", selectedItem.data.card!.code)}
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                      CVV
                    </Button>
                  </div>
                </div>
              )}

              {selectedItem.data.identity && (
                <div className="divide-y divide-border rounded-panel border border-border bg-surface overflow-hidden">
                  {(
                    [
                      [
                        isEn ? "Full name" : "Nombre completo",
                        [selectedItem.data.identity.firstName, selectedItem.data.identity.lastName]
                          .filter(Boolean)
                          .join(" "),
                      ],
                      [t("auth.email"), selectedItem.data.identity.email],
                      [t("vault.phone"), selectedItem.data.identity.phone],
                      [t("vault.company"), selectedItem.data.identity.company],
                      [
                        isEn ? "Address" : "Dirección",
                        [
                          selectedItem.data.identity.address1,
                          selectedItem.data.identity.postalCode,
                          selectedItem.data.identity.city,
                          selectedItem.data.identity.country,
                        ]
                          .filter(Boolean)
                          .join(", "),
                      ],
                      [isEn ? "Tax ID" : "NIF / CIF", selectedItem.data.identity.taxId],
                    ] as Array<[string, string]>
                  )
                    .filter(([, val]) => Boolean(val))
                    .map(([label, val]) => (
                      <div key={label} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-muted">{label}</div>
                          <div className="truncate text-[13px] text-text">{val}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(label, val)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {selectedItem.data.customFields && selectedItem.data.customFields.length > 0 && (
                <div className="divide-y divide-border rounded-panel border border-border bg-surface overflow-hidden">
                  {selectedItem.data.customFields.map((field, idx) => {
                    const isHidden = field.type === "hidden" && !revealedCustomIdx[idx];
                    return (
                      <div key={`${field.name}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-muted">{field.name}</div>
                          <div className="truncate font-mono text-[12.5px] text-text">
                            {isHidden ? "••••••••" : field.value}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5">
                          {field.type === "hidden" && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedCustomIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised cursor-pointer"
                            >
                              {isHidden ? (
                                <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyText(field.name, field.value)}
                            className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedItem.data.notes && (
                <div className="rounded-panel border border-border bg-surface p-3">
                  <div className="text-[11px] text-muted mb-1">{t("vault.notes")}</div>
                  <p className="whitespace-pre-wrap text-[12.5px] text-text">
                    {selectedItem.data.notes}
                  </p>
                </div>
              )}

              {selectedItem.data.login?.passwordHistory &&
                selectedItem.data.login.passwordHistory.length > 0 && (
                  <div className="rounded-panel border border-border bg-surface overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowPassHistory((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-[12px] font-medium text-muted hover:bg-raised hover:text-text cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5" strokeWidth={1.6} />
                        {t("vault.passwordHistory")} ({selectedItem.data.login.passwordHistory.length})
                      </span>
                      <span>{showPassHistory ? "−" : "+"}</span>
                    </button>
                    {showPassHistory && (
                      <div className="divide-y divide-border border-t border-border">
                        {selectedItem.data.login.passwordHistory.map((h, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="truncate font-mono text-[12px] text-text">
                                {h.password}
                              </div>
                              <div className="text-[10.5px] text-muted">
                                {new Date(h.changedAt).toLocaleString(locale)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(t("vault.password"), h.password)}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              {confirmDelete ? (
                <div className="klaveo-alert-danger rounded-panel border p-3 flex flex-col gap-2">
                  <div className="text-[12px] font-medium text-danger">
                    {isEn
                      ? "Delete this item permanently from the extension?"
                      : "¿Seguro que deseas eliminar este elemento?"}
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => setConfirmDelete(false)}
                    >
                      {t("common.cancel")}
                    </Button>
                    <Button
                      variant="danger"
                      size="compact"
                      className="klaveo-btn-danger"
                      onClick={async () => {
                        await browser.runtime.sendMessage({
                          type: "DELETE_ENTRY",
                          entryId: selectedItem.id,
                        } satisfies ExtensionMessage);
                        setConfirmDelete(false);
                        setSelectedItemId(null);
                        await loadVaultState();
                        notify(t("vault.trashedToast"));
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      {t("common.delete")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="danger"
                  size="compact"
                  className="klaveo-btn-danger w-full"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  {t("common.delete")}
                </Button>
              )}
            </div>
          )
        ) : (
          <>
            {/* TAB 1: BOVEDA (Salud + Sugerencias + Favoritos + Todos) */}
            {tab === "vault" && (
              <div className="flex flex-col gap-3.5">
                {healthIssueIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setHealthOnly((v) => !v)}
                    className={`flex items-center justify-between gap-2 rounded-card border px-3 py-2 text-left text-[12px] transition-colors cursor-pointer ${
                      healthOnly
                        ? "klaveo-alert-warning-active text-warning font-semibold"
                        : "klaveo-alert-warning text-text"
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" strokeWidth={1.8} />
                      <span className="truncate">
                        {isEn
                          ? `${healthIssueIds.size} item(s) need security review`
                          : `${healthIssueIds.size} elemento(s) requieren revisión de seguridad`}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] uppercase text-warning">
                      {healthOnly ? (isEn ? "Clear" : "Ver todo") : isEn ? "Filter" : "Revisar"}
                    </span>
                  </button>
                )}

                {/* Seccion 1: Sugerencias de autorrelleno para la pestana activa */}
                <section>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <span>{t("ext.forThisSite")}</span>
                    <span className="font-mono text-[10px]">{matches.length}</span>
                  </div>
                  {matches.length === 0 ? (
                    <div className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface px-3 py-2.5 text-[12px] text-muted">
                      <span className="min-w-0 leading-snug">{t("ext.noSiteMatches")}</span>
                      <button
                        type="button"
                        onClick={openQuickAdd}
                        className="shrink-0 whitespace-nowrap text-accent font-medium hover:underline cursor-pointer"
                      >
                        + {isEn ? "Add" : "Añadir"}
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                      {matches.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => setSelectedItemId(m.id)}
                          className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-raised/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <BitwardenCipherAvatar
                              name={m.data.name}
                              type={m.type}
                              uri={settings.showSiteIcons ? m.data.login?.uris[0]?.uri : undefined}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-text">
                                {m.data.name}
                              </div>
                              <div className="truncate text-caption">{m.data.login?.username}</div>
                            </div>
                          </div>
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button size="compact" onClick={() => void handleFill(m.id)}>
                              {t("ext.fill")}
                            </Button>
                            {m.data.login?.totpSecret && totpMap[m.id] && (
                              <button
                                type="button"
                                title={t("vault.copyTotp")}
                                onClick={() => copyText("2FA", totpMap[m.id]!.code)}
                                className="flex h-7 px-1.5 items-center justify-center rounded-control border border-border text-[10px] font-semibold text-accent hover:bg-raised cursor-pointer"
                              >
                                2FA
                              </button>
                            )}
                            {m.data.login?.password && (
                              <button
                                type="button"
                                title={t("vault.copyPassword")}
                                onClick={() => copyText(t("vault.password"), m.data.login!.password)}
                                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Seccion 2: Favoritos */}
                {favorites.length > 0 && (
                  <section>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t("vault.favorites")} ({favorites.length})
                    </div>
                    <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                      {favorites.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => setSelectedItemId(item.id)}
                          className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-raised/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <BitwardenCipherAvatar
                              name={item.data.name}
                              type={item.type}
                              uri={settings.showSiteIcons ? item.data.login?.uris[0]?.uri : undefined}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-text">
                                {item.data.name}
                              </div>
                              <div className="truncate text-caption">
                                {item.data.login?.username ||
                                  item.data.card?.cardholderName ||
                                  item.data.identity?.email ||
                                  ""}
                              </div>
                            </div>
                          </div>
                          <Star className="h-3.5 w-3.5 fill-accent text-accent shrink-0" strokeWidth={1.5} />
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Seccion 3: Filtros por tipo + Todos los elementos */}
                <section>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t("ext.allItems")} ({filteredAll.length})
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: "all", label: isEn ? "All" : "Todos" },
                          { id: "login", label: isEn ? "Logins" : "Accesos" },
                          { id: "card", label: isEn ? "Cards" : "Tarjetas" },
                          { id: "identity", label: isEn ? "IDs" : "Ident." },
                          { id: "note", label: isEn ? "Notes" : "Notas" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTypeFilter(f.id)}
                          className={`rounded-pill border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                            typeFilter === f.id
                              ? "border-primary bg-primary text-white"
                              : "border-border bg-surface text-muted hover:text-text"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredAll.length === 0 ? (
                    <div className="rounded-card border border-border bg-surface px-3 py-6 text-center text-[12px] text-muted">
                      <p>{t("vault.emptyTitle")}</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                      {filteredAll.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => setSelectedItemId(item.id)}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-[13px] hover:bg-raised/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <BitwardenCipherAvatar
                              name={item.data.name}
                              type={item.type}
                              uri={settings.showSiteIcons ? item.data.login?.uris[0]?.uri : undefined}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-text">{item.data.name}</div>
                              <div className="truncate text-caption">
                                {item.data.login?.username ||
                                  item.data.card?.cardholderName ||
                                  item.data.identity?.email ||
                                  (item.type === "note" ? (isEn ? "Secure note" : "Nota segura") : "")}
                              </div>
                            </div>
                          </div>
                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {item.data.login?.username && (
                              <button
                                type="button"
                                title={t("vault.copyUsername")}
                                onClick={() => copyText(t("vault.username"), item.data.login!.username)}
                                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                              >
                                <User className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                            {item.data.login?.password && (
                              <button
                                type="button"
                                title={t("vault.copyPassword")}
                                onClick={() => copyText(t("vault.password"), item.data.login!.password)}
                                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                            {(item.type === "login" ||
                              item.type === "card" ||
                              item.type === "identity") && (
                              <Button
                                size="compact"
                                variant="secondary"
                                onClick={() => void handleFill(item.id)}
                              >
                                {t("ext.fill")}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: 2FA / AUTENTICADOR TOTP */}
            {tab === "totp" && (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="compact"
                    variant="secondary"
                    loading={capturingQr}
                    onClick={() => void handleCapturePageQr()}
                    className="w-full"
                  >
                    <QrCode className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                    <span className="truncate">{isEn ? "Scan page QR" : "Capturar QR"}</span>
                  </Button>
                  <Button
                    size="compact"
                    variant="secondary"
                    loading={capturingQr}
                    onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = "image/*";
                      input.onchange = () => {
                        const file = input.files?.[0];
                        if (file) void handleImportQrBlob(file);
                      };
                      input.click();
                    }}
                    className="w-full"
                  >
                    <ImageUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                    <span className="truncate">{isEn ? "Upload / Paste" : "Subir / Ctrl+V"}</span>
                  </Button>
                </div>

                {totpItems.length === 0 ? (
                  <div className="rounded-card border border-border bg-surface px-3 py-6 text-center text-[12px] text-muted">
                    <p>{t("auth2fa.emptyTitle")}</p>
                    <p className="mt-1 text-[11px]">{t("auth2fa.emptyDesc")}</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                    {totpItems.map((item) => {
                      const state = totpMap[item.id];
                      const urgent = Boolean(state && state.remaining <= 5);
                      const formatted = state
                        ? `${state.code.slice(0, 3)} ${state.code.slice(3)}`
                        : "--- ---";
                      const nextFormatted = state
                        ? `${state.nextCode.slice(0, 3)} ${state.nextCode.slice(3)}`
                        : "";
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2.5 px-3 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TotpRing
                              remainingSeconds={state?.remaining ?? 30}
                              period={state?.period ?? 30}
                              size={36}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[12px] font-medium text-text">
                                {item.data.name}
                              </div>
                              <div
                                className={`text-[16px] font-semibold tracking-widest text-secret ${
                                  urgent ? "text-warning" : "text-accent"
                                }`}
                              >
                                {formatted}
                              </div>
                              {nextFormatted && (
                                <div className="text-[10.5px] font-mono text-muted">
                                  {t("auth2fa.nextCode", { code: nextFormatted })}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              title={t("ext.fill")}
                              onClick={() => void handleFillTotp(item.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-control text-accent hover:bg-raised cursor-pointer"
                            >
                              <SendHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </button>
                            <button
                              type="button"
                              title={t("common.copy")}
                              onClick={() => state && copyText("2FA", state.code)}
                              className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: GENERADOR (3 modos: Contraseña, Frase, Alias + Historial) */}
            {tab === "generator" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="grid flex-1 min-w-0 grid-cols-3 gap-0.5 rounded-control border border-border bg-surface p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setGenMode("password");
                        regenerateSecret({ mode: "password", persist: true });
                      }}
                      className={`h-7 truncate rounded-control px-1 text-[11.5px] font-medium cursor-pointer ${
                        genMode === "password" ? "bg-primary text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      {isEn ? "Password" : "Contraseña"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGenMode("passphrase");
                        regenerateSecret({ mode: "passphrase", persist: true });
                      }}
                      className={`h-7 truncate rounded-control px-1 text-[11.5px] font-medium cursor-pointer ${
                        genMode === "passphrase" ? "bg-primary text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      {isEn ? "Passphrase" : "Frase"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGenMode("username");
                        regenerateSecret({ mode: "username" });
                      }}
                      className={`h-7 truncate rounded-control px-1 text-[11.5px] font-medium cursor-pointer ${
                        genMode === "username" ? "bg-primary text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      {isEn ? "Username" : "Alias"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGenHistory((v) => !v)}
                    title={isEn ? "Generator history" : "Historial del generador"}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-control border cursor-pointer ${
                      showGenHistory
                        ? "border-primary bg-primary text-white"
                        : "border-border bg-surface text-muted hover:text-text"
                    }`}
                  >
                    <History className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>

                {showGenHistory ? (
                  <div className="rounded-card border border-border bg-surface overflow-hidden">
                    <div className="flex items-center justify-between border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <span>{isEn ? "Generator History" : "Historial del generador"}</span>
                      <div className="flex items-center gap-2">
                        {genHistory.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setGenHistory([]);
                              void browser.storage.local
                                .remove(LOCAL_STORAGE_KEYS.GENERATOR_HISTORY)
                                .catch(() => undefined);
                            }}
                            className="text-[10.5px] font-normal text-danger hover:underline cursor-pointer"
                          >
                            {isEn ? "Clear" : "Limpiar"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowGenHistory(false)}
                          className="text-muted hover:text-text cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {genHistory.length === 0 ? (
                      <div className="p-4 text-center text-[12px] text-muted">
                        {isEn ? "No generated values yet." : "Aún no hay valores generados."}
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {genHistory.map((h) => (
                          <div
                            key={h.value}
                            className="flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <span className="truncate font-mono text-[12px] text-text">
                              {h.value}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(t("vault.password"), h.value)}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="rounded-card border border-border bg-surface p-3.5 text-secret break-all text-[15px] leading-relaxed text-text">
                      {genMode === "username" ? (
                        <span className="text-accent">{generatedPw}</span>
                      ) : (
                        renderColorizedSecret(generatedPw)
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Button
                        className="flex-1"
                        size="compact"
                        onClick={() =>
                          copyText(
                            genMode === "username" ? t("vault.username") : t("vault.password"),
                            generatedPw,
                          )
                        }
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                        {t("common.copy")}
                      </Button>
                      <Button
                        size="compact"
                        variant="secondary"
                        onClick={() => regenerateSecret()}
                      >
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} />
                        {t("gen.new")}
                      </Button>
                    </div>

                    <div className="rounded-card border border-border bg-surface p-3 flex flex-col gap-2.5">
                      {genMode === "username" ? (
                        <>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setUsernameKind("alias");
                                regenerateSecret({ mode: "username", userKind: "alias" });
                              }}
                              className={`flex items-center justify-center gap-1.5 rounded-control border px-2 py-2 text-[12px] font-medium cursor-pointer ${
                                usernameKind === "alias"
                                  ? "border-primary bg-primary/15 text-accent"
                                  : "border-border bg-bg text-muted hover:text-text"
                              }`}
                            >
                              <AtSign className="h-3.5 w-3.5" strokeWidth={1.6} />
                              {isEn ? "Plus email alias" : "Alias +sitio"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setUsernameKind("handle");
                                regenerateSecret({ mode: "username", userKind: "handle" });
                              }}
                              className={`flex items-center justify-center gap-1.5 rounded-control border px-2 py-2 text-[12px] font-medium cursor-pointer ${
                                usernameKind === "handle"
                                  ? "border-primary bg-primary/15 text-accent"
                                  : "border-border bg-bg text-muted hover:text-text"
                              }`}
                            >
                              <Globe className="h-3.5 w-3.5" strokeWidth={1.6} />
                              {isEn ? "Random handle" : "Usuario aleatorio"}
                            </button>
                          </div>
                          <p className="text-[11px] text-muted">
                            {usernameKind === "alias"
                              ? isEn
                                ? "Uses your vault email + active website tag so you can trace spam leaks."
                                : "Usa tu correo + etiqueta del sitio activo para rastrear filtraciones o spam."
                              : isEn
                                ? "Generates a unique readable handle with WebCrypto randomness."
                                : "Genera un identificador único legible con entropía criptográfica WebCrypto."}
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="text-muted">
                              {genMode === "password" ? t("gen.length") : t("gen.words")}
                            </span>
                            <span className="font-semibold text-text text-secret">
                              {genMode === "password" ? genLength : genWords}
                            </span>
                          </div>
                          {genMode === "password" ? (
                            <>
                              <input
                                type="range"
                                min={8}
                                max={64}
                                value={genLength}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  setGenLength(v);
                                  regenerateSecret({ len: v, persist: true });
                                }}
                                className="w-full accent-[#2E8B62]"
                              />
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                <Checkbox
                                  checked={genUpper}
                                  onCheckedChange={(v) => {
                                    setGenUpper(v);
                                    regenerateSecret({ upper: v, persist: true });
                                  }}
                                  label="A-Z"
                                />
                                <Checkbox
                                  checked={genLower}
                                  onCheckedChange={(v) => {
                                    setGenLower(v);
                                    regenerateSecret({ lower: v, persist: true });
                                  }}
                                  label="a-z"
                                />
                                <Checkbox
                                  checked={genDigits}
                                  onCheckedChange={(v) => {
                                    setGenDigits(v);
                                    regenerateSecret({ digits: v, persist: true });
                                  }}
                                  label="0-9"
                                />
                                <Checkbox
                                  checked={genSymbols}
                                  onCheckedChange={(v) => {
                                    setGenSymbols(v);
                                    regenerateSecret({ symbols: v, persist: true });
                                  }}
                                  label="!@#$%^&*"
                                />
                                <Checkbox
                                  checked={genNoAmbiguous}
                                  onCheckedChange={(v) => {
                                    setGenNoAmbiguous(v);
                                    regenerateSecret({ noAmbiguous: v, persist: true });
                                  }}
                                  label={isEn ? "Avoid ambiguous" : "Sin ambiguos"}
                                />
                              </div>
                            </>
                          ) : (
                            <>
                              <input
                                type="range"
                                min={3}
                                max={10}
                                value={genWords}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  setGenWords(v);
                                  regenerateSecret({ words: v, persist: true });
                                }}
                                className="w-full accent-[#2E8B62]"
                              />
                              <div className="flex items-center justify-between gap-2 text-[12px]">
                                <span className="text-muted">{t("gen.separator")}</span>
                                <div className="flex gap-1">
                                  {["-", ".", "_", " "].map((sep) => (
                                    <button
                                      key={sep}
                                      type="button"
                                      onClick={() => {
                                        setGenSeparator(sep);
                                        regenerateSecret({ separator: sep, persist: true });
                                      }}
                                      className={`h-6 w-7 rounded border font-mono text-[11px] cursor-pointer ${
                                        genSeparator === sep
                                          ? "border-primary bg-primary text-white"
                                          : "border-border bg-bg text-muted"
                                      }`}
                                    >
                                      {sep === " " ? "␣" : sep}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <Checkbox
                                  checked={genCapitalize}
                                  onCheckedChange={(v) => {
                                    setGenCapitalize(v);
                                    regenerateSecret({ capitalize: v, persist: true });
                                  }}
                                  label={t("gen.capitalize")}
                                />
                                <Checkbox
                                  checked={genIncludeNumber}
                                  onCheckedChange={(v) => {
                                    setGenIncludeNumber(v);
                                    regenerateSecret({ includeNumber: v, persist: true });
                                  }}
                                  label={t("gen.includeNumber")}
                                />
                              </div>
                            </>
                          )}
                          <div className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted">
                            <span>{t("gen.estimatedStrength")}</span>
                            <span className="font-semibold text-accent">
                              {evaluatePasswordStrength(generatedPw).label} (
                              {evaluatePasswordStrength(generatedPw).score}/4)
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 4: AJUSTES (Estilo Bitwarden) */}
            {tab === "settings" && (
              <div className="flex flex-col gap-3">
                <div className="rounded-card border border-border bg-surface p-3">
                  <div className="text-[11px] uppercase tracking-wider text-muted">
                    {isEn ? "Account" : "Cuenta"}
                  </div>
                  <div className="mt-1 truncate text-[13px] font-semibold text-text">{email}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-accent">
                      {connected
                        ? isEn
                          ? "Connected · AES-256-GCM v2"
                          : "Conectado · AES-256-GCM v2"
                        : isEn
                          ? "Offline encrypted vault"
                          : "Bóveda local cifrada"}
                    </span>
                    {pendingSyncCount > 0 && (
                      <span className="klaveo-alert-warning rounded-pill border px-2 py-0.5 text-[10px] font-medium text-warning">
                        {pendingSyncCount} {isEn ? "pending" : "pendiente(s)"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden text-[13px]">
                  <button
                    type="button"
                    onClick={() => void handleSync()}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-raised cursor-pointer"
                  >
                    <span>{isEn ? "Sync vault now" : "Sincronizar bóveda ahora"}</span>
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-muted ${syncing ? "animate-spin" : ""}`}
                      strokeWidth={1.6}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void browser.runtime.openOptionsPage()}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-raised cursor-pointer"
                  >
                    <span>{isEn ? "Autofill & Vault options" : "Opciones de autorrelleno y bóveda"}</span>
                    <Settings className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                  </button>
                  <a
                    href={deriveWebVaultUrl(serverUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-raised"
                  >
                    <span>{isEn ? "Open Klaveo Web Vault" : "Abrir Bóveda Web Klaveo"}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                  </a>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-[12.5px] text-muted">{isEn ? "Theme" : "Tema"}</span>
                    <ThemeToggle
                      theme={theme}
                      onChange={(th) => void persistSettingsPatch({ theme: th })}
                      locale={locale}
                      compact
                    />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-[12.5px] text-muted">{isEn ? "Language" : "Idioma"}</span>
                    <LocaleToggle
                      locale={locale}
                      onChange={(l) => void persistSettingsPatch({ locale: l })}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await browser.runtime.sendMessage({
                        type: "LOCK_VAULT",
                      } satisfies ExtensionMessage);
                      await loadVaultState();
                    }}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-raised cursor-pointer"
                  >
                    <span>{t("vault.lock")}</span>
                    <Lock className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left text-danger hover:bg-raised cursor-pointer"
                  >
                    <span>{t("auth.signOut")}</span>
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        </div>
      </main>

      {/* Barra inferior de 4 pestanas con acento dorado Klaveo */}
      <nav className="grid h-13 shrink-0 grid-cols-4 border-t border-border bg-surface text-[11px]">
        {(
          [
            { id: "vault", label: t("nav.vault"), icon: ShieldCheck },
            { id: "totp", label: "2FA", icon: QrCode },
            { id: "generator", label: t("nav.generator"), icon: RefreshCw },
            { id: "settings", label: t("nav.settings"), icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id && !selectedItem && !addingQuick;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedItemId(null);
                setEditingItem(false);
                setAddingQuick(false);
                setConfirmDelete(false);
                setTab(item.id);
              }}
              className={`flex min-w-0 flex-col items-center justify-center gap-0.5 py-2 transition-colors cursor-pointer ${
                active
                  ? "border-t-2 border-[#FFD400] text-text font-semibold"
                  : "border-t-2 border-transparent text-muted hover:text-text"
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? "text-accent" : ""}`} strokeWidth={1.7} />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

// Detectar contexto real de ejecucion MV3 (Popout, Side Panel, Tab vs Popup nativo 380x600)
(() => {
  const rootEl = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  if (params.get("popout") === "1" || params.get("mode") === "sidepanel") {
    rootEl.classList.add("klaveo-fluid");
    return;
  }
  const ch = (
    globalThis as unknown as {
      chrome?: {
        extension?: { getViews?: (opts: { type: string }) => Window[] };
        runtime?: {
          getContexts?: (filter: { documentUrls?: string[] }) => Promise<Array<{ contextType?: string }>>;
        };
      };
    }
  ).chrome;
  // Si esta ventana exacta es el popup nativo de la barra, mantener siempre 380x600 fijo
  try {
    const popupViews = ch?.extension?.getViews?.({ type: "popup" });
    if (Array.isArray(popupViews) && popupViews.includes(window)) {
      return;
    }
  } catch {
    // Continuar con deteccion por getContexts / tabs
  }
  if (typeof ch?.runtime?.getContexts === "function") {
    void ch.runtime
      .getContexts({ documentUrls: [window.location.href] })
      .then((contexts) => {
        const isFluidContext = contexts.some(
          (c) => c.contextType === "SIDE_PANEL" || c.contextType === "TAB",
        );
        if (isFluidContext) {
          rootEl.classList.add("klaveo-fluid");
        }
      })
      .catch(() => undefined);
    return;
  }
  // Fallback para Firefox (Sidebar / Tab)
  void browser.tabs
    ?.getCurrent?.()
    .then((tab) => {
      if (tab?.id !== undefined || window.innerHeight > 620) {
        rootEl.classList.add("klaveo-fluid");
      }
    })
    .catch(() => undefined);
})();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <KlaveoMotionProvider>
      <PopupApp />
    </KlaveoMotionProvider>
  </React.StrictMode>,
);
