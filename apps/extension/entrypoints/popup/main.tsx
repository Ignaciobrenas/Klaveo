// Popup de la extension (360 x 520) sin mocks: alta rapida, sync en vivo, autenticador 2FA, captura QR e iconos animados
import React, { useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Copy,
  ExternalLink,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  SendHorizontal,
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
  AnimatedLockIcon,
  AnimatedPage,
  AnimatedQrCodeIcon,
  AnimatedRefreshIcon,
  AnimatedSettingsIcon,
  AnimatedShieldCheckIcon,
  AnimatedShieldIcon,
  AuthSmokeBackdrop,
  Banner,
  Button,
  Input,
  KlaveoLogo,
  KlaveoMotionProvider,
  LocaleToggle,
  PasswordField,
  ThemeToggle,
  TotpRing,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import type {
  AuthActionResponse,
  CaptureQrResponse,
  ExtensionCipherEntry,
  ExtensionMessage,
  ExtensionStatusResponse,
} from "../../lib/messages";
import "../style.css";

type PopupTab = "vault" | "generator" | "totp";
type AuthView = "login" | "register" | "unlock";

interface TotpState {
  code: string;
  nextCode: string;
  remaining: number;
  period: number;
}

function PopupApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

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
  const [query, setQuery] = useState("");
  const [activeUrl, setActiveUrl] = useState("");
  const [matches, setMatches] = useState<ExtensionCipherEntry[]>([]);
  const [allItems, setAllItems] = useState<ExtensionCipherEntry[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [capturingQr, setCapturingQr] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Formulario compacto de alta rapida (acceso + 2FA opcional)
  const [addingQuick, setAddingQuick] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickUser, setQuickUser] = useState("");
  const [quickPass, setQuickPass] = useState("");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickTotp, setQuickTotp] = useState("");

  const [genMode, setGenMode] = useState<"password" | "passphrase">("password");
  const [genLength, setGenLength] = useState(20);
  const [genWords, setGenWords] = useState(5);
  const [generatedPw, setGeneratedPw] = useState(() =>
    generatePassword({ length: 20, uppercase: true, lowercase: true, digits: true, symbols: true }),
  );
  const [totpMap, setTotpMap] = useState<Record<string, TotpState>>({});

  const regenerateSecret = (
    mode: "password" | "passphrase" = genMode,
    len: number = genLength,
    words: number = genWords,
  ) => {
    setGeneratedPw(
      mode === "passphrase"
        ? generatePassphrase({ words, separator: "-", capitalize: true, includeNumber: true })
        : generatePassword({
            length: len,
            uppercase: true,
            lowercase: true,
            digits: true,
            symbols: true,
          }),
    );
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
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    const tick = async () => {
      const next: Record<string, TotpState> = {};
      for (const item of allItems) {
        const secret = item.data.login?.totpSecret;
        if (!secret) continue;
        const r = await generateTotpWithNext({ secret });
        next[item.id] = {
          code: r.code,
          nextCode: r.nextCode,
          remaining: r.remainingSeconds,
          period: r.period,
        };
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
    window.setTimeout(() => setFeedback(null), 2800);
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
    setQuickName(defaultHost);
    setQuickUrl(activeUrl.startsWith("http") ? activeUrl : "");
    setQuickUser(email);
    setQuickPass(
      generatePassword({ length: 20, uppercase: true, lowercase: true, digits: true, symbols: true }),
    );
    setQuickTotp("");
    setAddingQuick(true);
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    const res = (await browser.runtime.sendMessage({
      type: "CREATE_ENTRY",
      name: quickName.trim(),
      username: quickUser.trim(),
      password: quickPass,
      url: quickUrl.trim() || undefined,
      totpSecret: quickTotp.trim() || undefined,
    } satisfies ExtensionMessage)) as { ok: boolean };
    if (res.ok) {
      setAddingQuick(false);
      await loadVaultState();
      notify(t("vault.savedToast"));
    }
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
        notify(locale === "en" ? "Vault synced." : "Bóveda sincronizada.");
      } else {
        notify(locale === "en" ? "Offline encrypted mode." : "Modo local cifrado.");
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
    if (!q) return allItems;
    return allItems.filter(
      (i) =>
        i.data.name.toLowerCase().includes(q) ||
        (i.data.login?.username.toLowerCase().includes(q) ?? false),
    );
  }, [allItems, query]);

  const totpItems = useMemo(
    () => filteredAll.filter((i) => Boolean(i.data.login?.totpSecret)),
    [filteredAll],
  );

  if (!unlocked) {
    return (
      <div className="relative klaveo-ambient flex h-full flex-col justify-between p-4 bg-bg overflow-y-auto">
        <AuthSmokeBackdrop theme={theme} fixed={false} />

        <div className="relative z-10">
          <div className="flex items-center justify-between gap-2 rounded-panel border border-border klaveo-glass px-2.5 py-1.5 shadow-panel">
            <KlaveoLogo size={20} showWordmark />
            <div className="flex items-center gap-1">
              <LocaleToggle locale={locale} onChange={setLocale} />
              <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
            </div>
          </div>

          <AnimatedPage className="mt-3.5 rounded-panel border border-border klaveo-glass p-4 shadow-elevated">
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

            <div className="mt-3 flex items-center justify-between text-[12px]">
              {authView === "unlock" ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-muted hover:text-text cursor-pointer"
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
          </AnimatedPage>
        </div>

        <div className="relative z-10 mt-3 flex items-center justify-between rounded-control border border-border klaveo-glass px-2.5 py-1.5 text-caption">
          <span>Zero-knowledge · AES-256-GCM</span>
          <button
            type="button"
            onClick={() => void browser.runtime.openOptionsPage()}
            className="text-accent hover:underline cursor-pointer"
          >
            {t("ext.options")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="klaveo-ambient flex h-full flex-col bg-bg">
      <header className="flex items-center gap-1.5 border-b border-border bg-surface/95 p-2.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("vault.searchPlaceholder")}
            className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-2 text-[13px] text-text placeholder:text-muted"
          />
        </div>
        <button
          type="button"
          onClick={openQuickAdd}
          aria-label={t("vault.newItem")}
          title={t("vault.newItem")}
          className="flex h-8 w-8 items-center justify-center rounded-control border border-accent/50 bg-accent/15 text-accent hover:bg-accent hover:text-white transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
        </button>
        {connected && (
          <button
            type="button"
            onClick={() => void handleSync()}
            aria-label="Sincronizar"
            title={locale === "en" ? "Sync vault" : "Sincronizar bóveda"}
            className="flex h-8 w-8 items-center justify-center rounded-control border border-border bg-bg text-muted hover:text-text transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} strokeWidth={1.5} />
          </button>
        )}
        <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
        <button
          type="button"
          onClick={async () => {
            await browser.runtime.sendMessage({ type: "LOCK_VAULT" } satisfies ExtensionMessage);
            setUnlocked(false);
          }}
          aria-label={t("vault.lock")}
          title={t("vault.lock")}
          className="flex h-8 w-8 items-center justify-center rounded-control border border-border bg-bg text-muted hover:text-text transition-colors cursor-pointer"
        >
          <AnimatedLockIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </header>

      {feedback && (
        <div className="border-b border-border bg-raised px-3 py-1.5 text-[12px] text-accent">
          {feedback}
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-3">
        {addingQuick ? (
          <AnimatedPage key="quick-add" className="rounded-panel border border-border bg-surface p-3.5 shadow-panel">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[14px] font-semibold text-text">{t("vault.newItem")}</span>
              <button
                type="button"
                onClick={() => setAddingQuick(false)}
                aria-label={t("common.cancel")}
                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <form onSubmit={handleQuickCreate} className="flex flex-col gap-2.5">
              <Input
                compact
                label={t("vault.name")}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                required
              />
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
              <div className="mt-1 flex justify-end gap-2">
                <Button size="compact" variant="secondary" onClick={() => setAddingQuick(false)}>
                  {t("common.cancel")}
                </Button>
                <Button size="compact" type="submit">
                  {t("common.save")}
                </Button>
              </div>
            </form>
          </AnimatedPage>
        ) : (
          <>
            {tab === "vault" && (
              <AnimatedPage key="tab-vault" className="flex flex-col gap-3">
                <div>
                  <div className="mb-1.5 text-[12px] font-medium text-muted">
                    {t("ext.forThisSite")}
                  </div>
                  {matches.length === 0 ? (
                    <div className="rounded-card border border-border bg-surface px-3 py-2.5 text-[12px] text-muted">
                      {t("ext.noSiteMatches")}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {matches.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface px-3 py-2 shadow-sm hover:border-border-strong transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-text">
                              {m.data.name}
                            </div>
                            <div className="truncate text-caption">{m.data.login?.username}</div>
                          </div>
                          <Button size="compact" onClick={() => void handleFill(m.id)}>
                            {t("ext.fill")}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-muted">
                    <span>{t("ext.allItems")}</span>
                    <a
                      href="http://localhost:5173"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-accent hover:underline"
                    >
                      <span>Web</span>
                      <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                    </a>
                  </div>
                  {filteredAll.length === 0 ? (
                    <div className="rounded-card border border-border bg-surface px-3 py-5 text-center text-[12px] text-muted">
                      <p>{t("vault.emptyTitle")}</p>
                      <p className="mt-1 text-[11px]">{t("vault.emptyFolder")}</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                      {filteredAll.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-[13px] hover:bg-raised/60 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-text">{item.data.name}</div>
                            <div className="truncate text-caption">{item.data.login?.username}</div>
                          </div>
                          <div className="flex items-center gap-0.5">
                            {item.data.login?.username && (
                              <button
                                type="button"
                                aria-label={t("vault.copyUsername")}
                                title={t("vault.copyUsername")}
                                onClick={() => {
                                  void navigator.clipboard.writeText(item.data.login?.username ?? "");
                                  notify(
                                    t("vault.copiedClipboard", {
                                      label: t("vault.username"),
                                      seconds: 30,
                                    }),
                                  );
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                              >
                                <User className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={t("vault.copyPassword")}
                              title={t("vault.copyPassword")}
                              onClick={() => {
                                void navigator.clipboard.writeText(item.data.login?.password ?? "");
                                notify(
                                  t("vault.copiedClipboard", {
                                    label: t("vault.password"),
                                    seconds: 30,
                                  }),
                                );
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label={t("common.delete")}
                              title={t("common.delete")}
                              onClick={async () => {
                                await browser.runtime.sendMessage({
                                  type: "DELETE_ENTRY",
                                  entryId: item.id,
                                } satisfies ExtensionMessage);
                                await loadVaultState();
                                notify(t("vault.trashedToast"));
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <Button
                              size="compact"
                              variant="secondary"
                              onClick={() => void handleFill(item.id)}
                            >
                              {t("ext.fill")}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-danger cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" strokeWidth={1.5} />
                    {t("auth.signOut")}
                  </button>
                </div>
              </AnimatedPage>
            )}

            {tab === "generator" && (
              <AnimatedPage key="tab-generator" className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-1.5 rounded-control border border-border bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setGenMode("password");
                      regenerateSecret("password", genLength, genWords);
                    }}
                    className={`h-7 rounded-control text-[12px] font-medium transition-colors cursor-pointer ${
                      genMode === "password"
                        ? "bg-raised text-accent"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {t("gen.modePassword")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGenMode("passphrase");
                      regenerateSecret("passphrase", genLength, genWords);
                    }}
                    className={`h-7 rounded-control text-[12px] font-medium transition-colors cursor-pointer ${
                      genMode === "passphrase"
                        ? "bg-raised text-accent"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {t("gen.modePassphrase")}
                  </button>
                </div>

                <div className="rounded-card border border-border bg-surface p-3.5 text-secret break-all text-[15px] text-accent shadow-sm">
                  {generatedPw}
                </div>

                <div className="rounded-card border border-border bg-surface px-3 py-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-muted">
                      {genMode === "password" ? t("gen.length") : t("gen.words")}
                    </span>
                    <span className="font-semibold text-text text-secret">
                      {genMode === "password" ? genLength : genWords}
                    </span>
                  </div>
                  {genMode === "password" ? (
                    <input
                      type="range"
                      min={12}
                      max={48}
                      value={genLength}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenLength(v);
                        regenerateSecret("password", v, genWords);
                      }}
                      className="w-full accent-[#2E8B62]"
                    />
                  ) : (
                    <input
                      type="range"
                      min={3}
                      max={8}
                      value={genWords}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenWords(v);
                        regenerateSecret("passphrase", genLength, v);
                      }}
                      className="w-full accent-[#2E8B62]"
                    />
                  )}
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>{t("gen.estimatedStrength")}</span>
                    <span className="font-medium text-accent">
                      {evaluatePasswordStrength(generatedPw).score}/4
                    </span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    size="compact"
                    onClick={() => {
                      void navigator.clipboard.writeText(generatedPw);
                      notify(
                        t("vault.copiedClipboard", { label: t("vault.password"), seconds: 30 }),
                      );
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {t("common.copy")}
                  </Button>
                  <Button
                    size="compact"
                    variant="secondary"
                    onClick={() => regenerateSecret()}
                  >
                    <AnimatedRefreshIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {t("gen.new")}
                  </Button>
                </div>
              </AnimatedPage>
            )}

            {tab === "totp" && (
              <AnimatedPage key="tab-totp" className="flex flex-col gap-2.5">
                <Button
                  size="compact"
                  variant="secondary"
                  loading={capturingQr}
                  onClick={() => void handleCapturePageQr()}
                  className="w-full"
                >
                  <AnimatedQrCodeIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {t("auth2fa.capturePageQr")}
                </Button>

                {totpItems.length === 0 ? (
                  <div className="rounded-card border border-border bg-surface px-3 py-5 text-center text-[12px] text-muted">
                    <p>{t("auth2fa.emptyTitle")}</p>
                    <p className="mt-1 text-[11px]">{t("auth2fa.emptyDesc")}</p>
                  </div>
                ) : (
                  totpItems.map((item) => {
                    const state = totpMap[item.id];
                    const formatted = state
                      ? `${state.code.slice(0, 3)} ${state.code.slice(3)}`
                      : "--- ---";
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2.5 rounded-card border border-border bg-surface px-3 py-2.5 shadow-sm hover:border-border-strong transition-colors"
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
                            <div className="text-[16px] font-semibold tracking-widest text-accent text-secret">
                              {formatted}
                            </div>
                            {state && (
                              <div className="text-[10px] text-muted text-secret">
                                {t("auth2fa.nextCode", {
                                  code: `${state.nextCode.slice(0, 3)} ${state.nextCode.slice(3)}`,
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={t("common.copy")}
                            title={t("common.copy")}
                            onClick={() => {
                              if (state) {
                                void navigator.clipboard.writeText(state.code);
                                notify(t("vault.copiedClipboard", { label: "2FA", seconds: 30 }));
                              }
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-control border border-border bg-bg text-muted hover:text-text cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                          <Button
                            size="compact"
                            onClick={() => void handleFillTotp(item.id)}
                            title={t("auth2fa.fillCode")}
                          >
                            <SendHorizontal className="h-3 w-3" strokeWidth={1.5} />
                            2FA
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </AnimatedPage>
            )}
          </>
        )}
      </main>

      <footer className="grid grid-cols-4 border-t border-border bg-surface text-[12px]">
        <button
          type="button"
          onClick={() => {
            setAddingQuick(false);
            setTab("vault");
          }}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === "vault" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <AnimatedShieldIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.vault")}
        </button>
        <button
          type="button"
          onClick={() => {
            setAddingQuick(false);
            setTab("generator");
          }}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === "generator" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <AnimatedRefreshIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.generator")}
        </button>
        <button
          type="button"
          onClick={() => {
            setAddingQuick(false);
            setTab("totp");
          }}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === "totp" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <AnimatedShieldCheckIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
          2FA
        </button>
        <button
          type="button"
          onClick={() => void browser.runtime.openOptionsPage()}
          aria-label={t("ext.options")}
          className="flex h-10 items-center justify-center gap-1 text-muted hover:text-text cursor-pointer transition-colors"
        >
          <AnimatedSettingsIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.settings")}
        </button>
      </footer>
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
