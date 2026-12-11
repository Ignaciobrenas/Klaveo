// Popup estilo Bitwarden (380x600) sin gradientes: Boveda con detalle/edicion, Tarjetas, Generador con historial, 2FA QR y Ajustes
import React, { useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  History,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  SendHorizontal,
  Settings,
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
import { translate } from "@klaveo/shared";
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
  type ExtensionCipherEntry,
  type ExtensionMessage,
  type ExtensionStatusResponse,
  LOCAL_STORAGE_KEYS,
} from "../../lib/messages";
import "../style.css";

type PopupTab = "vault" | "totp" | "generator" | "settings";
type AuthView = "login" | "register" | "unlock";
type TypeFilter = "all" | "login" | "card" | "note";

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

function PopupApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const isEn = locale === "en";

  const [unlocked, setUnlocked] = useState(false);
  const [hasAccount, setHasAccount] = useState(false);
  const [connected, setConnected] = useState(false);
  const [authView, setAuthView] = useState<AuthView>("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [serverUrl, setServerUrl] = useState("http://localhost:3000");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<PopupTab>("vault");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [query, setQuery] = useState("");
  const [activeUrl, setActiveUrl] = useState("");
  const [matches, setMatches] = useState<ExtensionCipherEntry[]>([]);
  const [allItems, setAllItems] = useState<ExtensionCipherEntry[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState(false);
  const [revealPass, setRevealPass] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [capturingQr, setCapturingQr] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Alta / Edicion rapida (acceso, tarjeta o nota)
  const [addingQuick, setAddingQuick] = useState(false);
  const [quickType, setQuickType] = useState<"login" | "card" | "note">("login");
  const [quickName, setQuickName] = useState("");
  const [quickUser, setQuickUser] = useState("");
  const [quickPass, setQuickPass] = useState("");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickTotp, setQuickTotp] = useState("");
  const [quickNotes, setQuickNotes] = useState("");
  const [quickCardHolder, setQuickCardHolder] = useState("");
  const [quickCardNumber, setQuickCardNumber] = useState("");
  const [quickCardMonth, setQuickCardMonth] = useState("01");
  const [quickCardYear, setQuickCardYear] = useState("2028");
  const [quickCardCvv, setQuickCardCvv] = useState("");

  // Generador estilo Bitwarden con opciones completas e historial persistente
  const [genMode, setGenMode] = useState<"password" | "passphrase">("password");
  const [genLength, setGenLength] = useState(20);
  const [genWords, setGenWords] = useState(5);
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

  const pushGenHistory = (value: string) => {
    setGenHistory((prev) => {
      const next = [{ value, createdAt: new Date().toISOString() }, ...prev.filter((x) => x.value !== value)].slice(0, 10);
      void browser.storage.local.set({ [LOCAL_STORAGE_KEYS.GENERATOR_HISTORY]: next }).catch(() => undefined);
      return next;
    });
  };

  const regenerateSecret = (opts?: {
    mode?: "password" | "passphrase";
    len?: number;
    words?: number;
    upper?: boolean;
    lower?: boolean;
    digits?: boolean;
    symbols?: boolean;
    noAmbiguous?: boolean;
  }) => {
    const mode = opts?.mode ?? genMode;
    const len = opts?.len ?? genLength;
    const words = opts?.words ?? genWords;
    const upper = opts?.upper ?? genUpper;
    const lower = opts?.lower ?? genLower;
    const digits = opts?.digits ?? genDigits;
    const symbols = opts?.symbols ?? genSymbols;
    const noAmbiguous = opts?.noAmbiguous ?? genNoAmbiguous;
    const safeLower = !upper && !lower && !digits && !symbols ? true : lower;

    const next =
      mode === "passphrase"
        ? generatePassphrase({ words, separator: "-", capitalize: true, includeNumber: true })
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
  };

  const loadVaultState = async () => {
    const status = (await browser.runtime.sendMessage({
      type: "GET_STATUS",
    } satisfies ExtensionMessage)) as ExtensionStatusResponse;
    setUnlocked(status.unlocked);
    setHasAccount(status.hasAccount);
    setConnected(status.connected);
    setServerUrl(status.serverUrl || "http://localhost:3000");
    if (status.email) {
      setEmail(status.email);
    }
    if (!status.unlocked) {
      setAuthView(status.hasAccount ? "unlock" : "login");
    } else {
      const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
      const url = activeTab?.url ?? "";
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
    void loadVaultState();
    void browser.storage.local
      .get(LOCAL_STORAGE_KEYS.GENERATOR_HISTORY)
      .then((res) => {
        const list = res[LOCAL_STORAGE_KEYS.GENERATOR_HISTORY] as GeneratorHistoryItem[] | undefined;
        if (Array.isArray(list)) setGenHistory(list);
      })
      .catch(() => undefined);
  }, []);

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

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2600);
  };

  const copyText = (label: string, value: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    notify(t("vault.copiedClipboard", { label, seconds: 30 }));
  };

  const openPopout = () => {
    const popupUrl = browser.runtime.getURL("/popup.html");
    void browser.windows?.create?.({
      url: popupUrl,
      type: "popup",
      width: 400,
      height: 640,
    });
  };

  const openQuickAdd = () => {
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
    setQuickType("login");
    setQuickName(defaultHost);
    setQuickUrl(activeUrl.startsWith("http") ? activeUrl : "");
    setQuickUser(email);
    setQuickPass(
      generatePassword({ length: 20, uppercase: true, lowercase: true, digits: true, symbols: true }),
    );
    setQuickTotp("");
    setQuickNotes("");
    setQuickCardHolder("");
    setQuickCardNumber("");
    setQuickCardMonth("01");
    setQuickCardYear("2028");
    setQuickCardCvv("");
    setAddingQuick(true);
  };

  const openEditSelected = (item: ExtensionCipherEntry) => {
    setQuickName(item.data.name);
    setQuickUser(item.data.login?.username ?? "");
    setQuickPass(item.data.login?.password ?? "");
    setQuickUrl(item.data.login?.uris[0]?.uri ?? "");
    setQuickTotp(item.data.login?.totpSecret ?? "");
    setQuickNotes(item.data.notes ?? "");
    setEditingItem(true);
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    const res = (await browser.runtime.sendMessage({
      type: "CREATE_ENTRY",
      entryType: quickType,
      name: quickName.trim(),
      username: quickUser.trim(),
      password: quickPass,
      url: quickUrl.trim() || undefined,
      totpSecret: quickTotp.trim() || undefined,
      notes: quickNotes.trim(),
      card:
        quickType === "card"
          ? {
              cardholderName: quickCardHolder.trim(),
              number: quickCardNumber.trim(),
              expMonth: quickCardMonth.trim(),
              expYear: quickCardYear.trim(),
              code: quickCardCvv.trim(),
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
    const res = (await browser.runtime.sendMessage({
      type: "UPDATE_ENTRY",
      entryId: selectedItemId,
      name: quickName.trim(),
      username: quickUser.trim(),
      password: quickPass,
      url: quickUrl.trim(),
      totpSecret: quickTotp.trim(),
      notes: quickNotes,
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
      await loadVaultState();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await browser.runtime.sendMessage({ type: "SIGN_OUT" } satisfies ExtensionMessage);
    setUnlocked(false);
    setHasAccount(false);
    setEmail("");
    setMasterPassword("");
    setAllItems([]);
    setMatches([]);
    setSelectedItemId(null);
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
        notify(isEn ? "Offline encrypted mode." : "Modo local cifrado.");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleFill = async (entryId: string) => {
    await browser.runtime.sendMessage({
      type: "FILL_ACTIVE_TAB",
      entryId,
    } satisfies ExtensionMessage);
    notify(t("ext.filledToast"));
  };

  const handleFillTotp = async (entryId: string) => {
    const res = (await browser.runtime.sendMessage({
      type: "FILL_ACTIVE_TAB_TOTP",
      entryId,
    } satisfies ExtensionMessage)) as { ok: boolean; filled: boolean; code?: string };
    if (res.code && !res.filled) {
      void navigator.clipboard.writeText(res.code);
      notify(t("vault.copiedClipboard", { label: "2FA", seconds: 30 }));
    } else if (res.ok) {
      notify(t("ext.filledToast"));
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
        notify(t("auth2fa.captureNotFound"));
      }
    } finally {
      setCapturingQr(false);
    }
  };

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((i) => {
      if (typeFilter !== "all" && i.type !== typeFilter) return false;
      if (!q) return true;
      return (
        i.data.name.toLowerCase().includes(q) ||
        (i.data.login?.username.toLowerCase().includes(q) ?? false) ||
        (i.data.login?.uris.some((u) => u.uri.toLowerCase().includes(q)) ?? false) ||
        i.data.notes.toLowerCase().includes(q)
      );
    });
  }, [allItems, query, typeFilter]);

  const favorites = useMemo(() => filteredAll.filter((i) => i.favorite), [filteredAll]);
  const totpItems = useMemo(
    () => filteredAll.filter((i) => Boolean(i.data.login?.totpSecret)),
    [filteredAll],
  );
  const selectedItem = useMemo(
    () => allItems.find((i) => i.id === selectedItemId) ?? null,
    [allItems, selectedItemId],
  );

  // =========================================================================
  // PANTALLA DE ACCESO / DESBLOQUEO (Estilo plano Bitwarden)
  // =========================================================================
  if (!unlocked) {
    return (
      <div className="flex h-full flex-col bg-bg text-text overflow-y-auto">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#264236] bg-[#15271F] px-3 text-[#E4EEE8]">
          <KlaveoLogo
            size={20}
            showWordmark
            wordmarkClassName="text-[#FFFFFF] font-semibold tracking-tight text-[15px]"
          />
          <div className="flex items-center gap-1">
            <LocaleToggle locale={locale} onChange={setLocale} />
            <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-between p-4">
          <div className="rounded-panel border border-border bg-surface p-4 shadow-panel">
            <h1 className="text-[16px] font-semibold text-text">
              {authView === "unlock"
                ? t("auth.unlockTitle")
                : authView === "register"
                  ? t("auth.createAccount")
                  : t("auth.loginTitle")}
            </h1>
            {authView === "unlock" && email && <p className="mt-0.5 text-caption">{email}</p>}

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

              <PasswordField
                label={t("auth.masterPassword")}
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                autoComplete={authView === "register" ? "new-password" : "current-password"}
                required
              />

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
    <div className="flex h-full flex-col bg-bg text-text">
      {/* Cabecera superior fija verde bosque solido estilo Bitwarden */}
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-[#264236] bg-[#15271F] px-2.5 text-[#E4EEE8]">
        {selectedItem || addingQuick ? (
          <div className="flex flex-1 items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setSelectedItemId(null);
                setEditingItem(false);
                setAddingQuick(false);
                setRevealPass(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-[13px] font-medium text-[#E4EEE8] hover:bg-[#1B3228] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.6} />
              <span>{isEn ? "Back" : "Volver"}</span>
            </button>
            <span className="truncate text-[13px] font-semibold">
              {addingQuick
                ? t("vault.newItem")
                : editingItem
                  ? isEn
                    ? "Edit item"
                    : "Editar elemento"
                  : selectedItem?.data.name}
            </span>
            {selectedItem && !editingItem ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={isEn ? "Favorite" : "Favorito"}
                  onClick={() => void handleToggleFavorite(selectedItem.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-control hover:bg-[#1B3228] cursor-pointer"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${selectedItem.favorite ? "fill-[#7CCBA2] text-[#7CCBA2]" : "text-[#93AB9D]"}`}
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
              <div className="w-8" />
            )}
          </div>
        ) : (
          <>
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#93AB9D]"
                strokeWidth={1.6}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("vault.searchPlaceholder")}
                className="h-8 w-full rounded-control border border-[#264236] bg-[#0F1D17] pl-8 pr-2 text-[12.5px] text-[#E4EEE8] placeholder:text-[#93AB9D] focus:border-[#7CCBA2] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={openQuickAdd}
              aria-label={t("vault.newItem")}
              title={t("vault.newItem")}
              className="flex h-8 w-8 items-center justify-center rounded-control bg-[#2E8B62] text-white hover:bg-[#37A173] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={openPopout}
              aria-label={isEn ? "Pop out window" : "Abrir en ventana"}
              title={isEn ? "Pop out window" : "Abrir en ventana independiente"}
              className="flex h-8 w-8 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-white cursor-pointer"
            >
              <SquareArrowOutUpRight className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={async () => {
                await browser.runtime.sendMessage({ type: "LOCK_VAULT" } satisfies ExtensionMessage);
                setUnlocked(false);
              }}
              aria-label={t("vault.lock")}
              title={t("vault.lock")}
              className="flex h-8 w-8 items-center justify-center rounded-control text-[#C5D6CC] hover:bg-[#1B3228] hover:text-white cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </>
        )}
      </header>

      {feedback && (
        <div className="flex items-center gap-2 border-b border-border bg-raised px-3 py-1.5 text-[12px] text-accent">
          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span className="truncate">{feedback}</span>
        </div>
      )}

      {/* Contenido principal desplazable */}
      <main className="flex-1 overflow-y-auto p-3">
        {/* 1. FORMULARIO DE ALTA RAPIDA (Login, Tarjeta o Nota) */}
        {addingQuick ? (
          <div className="rounded-panel border border-border bg-surface p-3.5 shadow-panel">
            <div className="mb-3 grid grid-cols-3 gap-1 rounded-control border border-border bg-bg p-0.5">
              {(
                [
                  { id: "login", label: isEn ? "Login" : "Acceso", icon: KeyRound },
                  { id: "card", label: isEn ? "Card" : "Tarjeta", icon: CreditCard },
                  { id: "note", label: isEn ? "Note" : "Nota", icon: FileText },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuickType(opt.id)}
                    className={`flex h-7 items-center justify-center gap-1 rounded-control text-[11.5px] font-medium cursor-pointer ${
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
                    onChange={(e) => setQuickPass(e.target.value)}
                    onGenerate={() =>
                      setQuickPass(
                        generatePassword({
                          length: 20,
                          uppercase: true,
                          lowercase: true,
                          digits: true,
                          symbols: true,
                        }),
                      )
                    }
                  />
                  <Input
                    compact
                    label={t("vault.website")}
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                    placeholder="https://..."
                  />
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
              <Textarea
                label={isEn ? "Notes" : "Notas"}
                value={quickNotes}
                onChange={(e) => setQuickNotes(e.target.value)}
                className="min-h-[60px]"
              />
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
          /* 2. VISTA DE DETALLE / EDICION DE ELEMENTO (Estilo Bitwarden) */
          editingItem ? (
            <form
              onSubmit={handleSaveEdit}
              className="flex flex-col gap-2.5 rounded-panel border border-border bg-surface p-3.5"
            >
              <Input
                compact
                label={t("vault.name")}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                required
              />
              {selectedItem.type === "login" && (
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
                    onChange={(e) => setQuickPass(e.target.value)}
                    onGenerate={() =>
                      setQuickPass(
                        generatePassword({
                          length: 20,
                          uppercase: true,
                          lowercase: true,
                          digits: true,
                          symbols: true,
                        }),
                      )
                    }
                  />
                  <Input
                    compact
                    label={t("vault.website")}
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                  />
                  <Input
                    compact
                    label="2FA TOTP"
                    value={quickTotp}
                    onChange={(e) => setQuickTotp(e.target.value)}
                  />
                </>
              )}
              <Textarea
                label={isEn ? "Notes" : "Notas"}
                value={quickNotes}
                onChange={(e) => setQuickNotes(e.target.value)}
                className="min-h-[60px]"
              />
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
                    uri={selectedItem.data.login?.uris[0]?.uri}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-text">
                      {selectedItem.data.name}
                    </div>
                    <div className="truncate text-caption">
                      {selectedItem.data.login?.username ||
                        selectedItem.data.card?.cardholderName ||
                        selectedItem.type}
                    </div>
                  </div>
                </div>
                {(selectedItem.type === "login" || selectedItem.type === "card") && (
                  <Button size="compact" onClick={() => void handleFill(selectedItem.id)}>
                    {t("ext.fill")}
                  </Button>
                )}
              </div>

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
                          {revealPass ? selectedItem.data.login.password : "••••••••••••••"}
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

                  {selectedItem.data.login.uris[0]?.uri && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[11px] text-muted">{t("vault.website")}</div>
                        <div className="truncate text-[12px] text-accent">
                          {selectedItem.data.login.uris[0]!.uri}
                        </div>
                      </div>
                      <a
                        href={
                          selectedItem.data.login.uris[0]!.uri.startsWith("http")
                            ? selectedItem.data.login.uris[0]!.uri
                            : `https://${selectedItem.data.login.uris[0]!.uri}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text"
                      >
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {selectedItem.data.card && (
                <div className="divide-y divide-border rounded-panel border border-border bg-surface overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <div>
                      <div className="text-[11px] text-muted">{isEn ? "Number" : "Número"}</div>
                      <div className="font-mono text-[13px] text-text">
                        {selectedItem.data.card.number}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText("Tarjeta", selectedItem.data.card!.number)}
                      className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <div>
                      <div className="text-[11px] text-muted">
                        {isEn ? "Expiry / CVV" : "Caducidad / CVV"}
                      </div>
                      <div className="font-mono text-[13px] text-text">
                        {selectedItem.data.card.expMonth}/{selectedItem.data.card.expYear} ·{" "}
                        {selectedItem.data.card.code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText("CVV", selectedItem.data.card!.code)}
                      className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
              )}

              {selectedItem.data.notes && (
                <div className="rounded-panel border border-border bg-surface p-3">
                  <div className="text-[11px] text-muted mb-1">{isEn ? "Notes" : "Notas"}</div>
                  <p className="whitespace-pre-wrap text-[12.5px] text-text">
                    {selectedItem.data.notes}
                  </p>
                </div>
              )}

              <Button
                variant="danger"
                size="compact"
                className="w-full"
                onClick={async () => {
                  await browser.runtime.sendMessage({
                    type: "DELETE_ENTRY",
                    entryId: selectedItem.id,
                  } satisfies ExtensionMessage);
                  setSelectedItemId(null);
                  await loadVaultState();
                  notify(t("vault.trashedToast"));
                }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                {t("common.delete")}
              </Button>
            </div>
          )
        ) : (
          <>
            {/* TAB 1: BOVEDA (Sugerencias de autorrelleno + Favoritos + Todos) */}
            {tab === "vault" && (
              <div className="flex flex-col gap-3.5">
                {/* Seccion 1: Sugerencias de autorrelleno para la pestana activa */}
                <section>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <span>{t("ext.forThisSite")}</span>
                    <span className="font-mono text-[10px]">{matches.length}</span>
                  </div>
                  {matches.length === 0 ? (
                    <div className="flex items-center justify-between rounded-card border border-border bg-surface px-3 py-2.5 text-[12px] text-muted">
                      <span>{t("ext.noSiteMatches")}</span>
                      <button
                        type="button"
                        onClick={openQuickAdd}
                        className="text-accent font-medium hover:underline cursor-pointer"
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
                              uri={m.data.login?.uris[0]?.uri}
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
                              uri={item.data.login?.uris[0]?.uri}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-text">
                                {item.data.name}
                              </div>
                              <div className="truncate text-caption">
                                {item.data.login?.username || item.data.card?.cardholderName || ""}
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
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t("ext.allItems")} ({filteredAll.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: "all", label: isEn ? "All" : "Todos" },
                          { id: "login", label: isEn ? "Logins" : "Accesos" },
                          { id: "card", label: isEn ? "Cards" : "Tarjetas" },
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
                              uri={item.data.login?.uris[0]?.uri}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-text">{item.data.name}</div>
                              <div className="truncate text-caption">
                                {item.data.login?.username ||
                                  item.data.card?.cardholderName ||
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
                            {(item.type === "login" || item.type === "card") && (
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
                <Button
                  size="compact"
                  variant="secondary"
                  loading={capturingQr}
                  onClick={() => void handleCapturePageQr()}
                  className="w-full"
                >
                  <QrCode className="h-3.5 w-3.5" strokeWidth={1.6} />
                  {t("auth2fa.capturePageQr")}
                </Button>

                {totpItems.length === 0 ? (
                  <div className="rounded-card border border-border bg-surface px-3 py-6 text-center text-[12px] text-muted">
                    <p>{t("auth2fa.emptyTitle")}</p>
                    <p className="mt-1 text-[11px]">{t("auth2fa.emptyDesc")}</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                    {totpItems.map((item) => {
                      const state = totpMap[item.id];
                      const formatted = state
                        ? `${state.code.slice(0, 3)} ${state.code.slice(3)}`
                        : "--- ---";
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2.5 px-3 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TotpRing
                              remainingSeconds={state?.remaining ?? 30}
                              period={state?.period ?? 30}
                              size={34}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[12px] font-medium text-text">
                                {item.data.name}
                              </div>
                              <div className="text-[16px] font-semibold tracking-widest text-accent text-secret">
                                {formatted}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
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

            {/* TAB 3: GENERADOR (Opciones completas + Historial estilo Bitwarden) */}
            {tab === "generator" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-2 gap-1 rounded-control border border-border bg-surface p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setGenMode("password");
                        regenerateSecret({ mode: "password" });
                      }}
                      className={`h-7 rounded-control text-[12px] font-medium cursor-pointer ${
                        genMode === "password" ? "bg-primary text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      {t("gen.modePassword")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGenMode("passphrase");
                        regenerateSecret({ mode: "passphrase" });
                      }}
                      className={`h-7 rounded-control text-[12px] font-medium cursor-pointer ${
                        genMode === "passphrase" ? "bg-primary text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      {t("gen.modePassphrase")}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGenHistory((v) => !v)}
                    title={isEn ? "Password history" : "Historial de contraseñas"}
                    className={`flex h-8 w-8 items-center justify-center rounded-control border cursor-pointer ${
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
                      <button
                        type="button"
                        onClick={() => setShowGenHistory(false)}
                        className="text-muted hover:text-text cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {genHistory.length === 0 ? (
                      <div className="p-4 text-center text-[12px] text-muted">
                        {isEn ? "No generated passwords yet." : "Aún no hay contraseñas generadas."}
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
                    <div className="rounded-card border border-border bg-surface p-3 text-secret break-all text-[15px] text-accent">
                      {generatedPw}
                    </div>

                    <div className="flex gap-2">
                      <Button
                        className="flex-1"
                        size="compact"
                        onClick={() => copyText(t("vault.password"), generatedPw)}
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
                              regenerateSecret({ len: v });
                            }}
                            className="w-full accent-[#2E8B62]"
                          />
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <Checkbox
                              checked={genUpper}
                              onCheckedChange={(v) => {
                                setGenUpper(v);
                                regenerateSecret({ upper: v });
                              }}
                              label="A-Z"
                            />
                            <Checkbox
                              checked={genLower}
                              onCheckedChange={(v) => {
                                setGenLower(v);
                                regenerateSecret({ lower: v });
                              }}
                              label="a-z"
                            />
                            <Checkbox
                              checked={genDigits}
                              onCheckedChange={(v) => {
                                setGenDigits(v);
                                regenerateSecret({ digits: v });
                              }}
                              label="0-9"
                            />
                            <Checkbox
                              checked={genSymbols}
                              onCheckedChange={(v) => {
                                setGenSymbols(v);
                                regenerateSecret({ symbols: v });
                              }}
                              label="!@#$%^&*"
                            />
                            <Checkbox
                              checked={genNoAmbiguous}
                              onCheckedChange={(v) => {
                                setGenNoAmbiguous(v);
                                regenerateSecret({ noAmbiguous: v });
                              }}
                              label={isEn ? "Avoid ambiguous" : "Sin ambiguos"}
                            />
                          </div>
                        </>
                      ) : (
                        <input
                          type="range"
                          min={3}
                          max={10}
                          value={genWords}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenWords(v);
                            regenerateSecret({ words: v });
                          }}
                          className="w-full accent-[#2E8B62]"
                        />
                      )}
                      <div className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted">
                        <span>{t("gen.estimatedStrength")}</span>
                        <span className="font-semibold text-accent">
                          {evaluatePasswordStrength(generatedPw).label} (
                          {evaluatePasswordStrength(generatedPw).score}/4)
                        </span>
                      </div>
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
                  <div className="mt-1 text-[11px] text-accent">
                    {connected
                      ? isEn
                        ? "Connected · AES-256-GCM v2"
                        : "Conectado · AES-256-GCM v2"
                      : isEn
                        ? "Offline encrypted vault"
                        : "Bóveda local cifrada"}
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
                    href="http://localhost:5173"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-raised"
                  >
                    <span>{isEn ? "Open Klaveo Web Vault" : "Abrir Bóveda Web Klaveo"}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                  </a>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-[12.5px] text-muted">{isEn ? "Theme" : "Tema"}</span>
                    <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-[12.5px] text-muted">{isEn ? "Language" : "Idioma"}</span>
                    <LocaleToggle locale={locale} onChange={setLocale} />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await browser.runtime.sendMessage({
                        type: "LOCK_VAULT",
                      } satisfies ExtensionMessage);
                      setUnlocked(false);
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
      </main>

      {/* Barra inferior de 4 pestanas exacta estilo Bitwarden */}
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
                setTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 transition-colors cursor-pointer ${
                active
                  ? "border-t-2 border-primary text-accent font-semibold"
                  : "border-t-2 border-transparent text-muted hover:text-text"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.7} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <KlaveoMotionProvider>
      <PopupApp />
    </KlaveoMotionProvider>
  </React.StrictMode>,
);
