// Aplicacion principal del cliente web Klaveo: Autenticador 2FA interno, animaciones Framer Motion, portapapeles con cuenta atras y temas
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ChevronDown,
  ClipboardCheck,
  Eye,
  EyeOff,
  Keyboard,
  KeyRound,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { type AuthenticatorAccount, translate } from "@klaveo/shared";
import {
  AnimatedActivityIcon,
  AnimatedBuildingIcon,
  type AnimatedIconProps,
  AnimatedLinkIcon,
  AnimatedLockIcon,
  AnimatedLogOutIcon,
  AnimatedPage,
  AnimatedRefreshIcon,
  AnimatedSettingsIcon,
  AnimatedShieldCheckIcon,
  AnimatedShieldIcon,
  AnimatedTransferIcon,
  Badge,
  type CommandAction,
  CommandPalette,
  Dialog,
  KlaveoLogo,
  KlaveoMotionProvider,
  LocaleToggle,
  ThemeToggle,
  ToastProvider,
  useLocale,
  useTheme,
  useToast,
} from "@klaveo/ui";
import { AuthenticatorView } from "./components/AuthenticatorView.js";
import { AuthScreens } from "./components/AuthScreens.js";
import { GeneratorView } from "./components/GeneratorView.js";
import { HealthReportView } from "./components/HealthReportView.js";
import {
  ImportExportView,
  OrganizationsView,
  SendsView,
  SettingsView,
} from "./components/SecondaryViews.js";
import { SendViewer } from "./components/SendViewer.js";
import { VaultWorkspace } from "./components/VaultWorkspace.js";
import {
  clearEncryptedCache,
  ClientVaultEngine,
  loadEncryptedCache,
  type VaultCipher,
  type VaultFolder,
} from "./state/vaultStore.js";
import {
  loadWebPreferences,
  resetWebPreferences,
  saveWebPreferences,
  type WebPreferences,
} from "./state/preferences.js";

type NavSection =
  | "vault"
  | "authenticator"
  | "generator"
  | "health"
  | "sends"
  | "import_export"
  | "organizations"
  | "settings";

const CLIPBOARD_CLEAR_SECONDS = 30;

function KlaveoWebAppInner() {
  const { pushToast } = useToast();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const engineRef = useRef(new ClientVaultEngine("/api"));
  const [prefs, setPrefs] = useState<WebPreferences>(() => loadWebPreferences());

  const updatePrefs = useCallback((patch: Partial<WebPreferences>) => {
    setPrefs((prev) => saveWebPreferences({ ...prev, ...patch }));
  }, []);

  const t = useCallback(
    (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const [authMode, setAuthMode] = useState<"login" | "register" | "unlock">(() =>
    loadEncryptedCache() ? "unlock" : "register",
  );
  const [unlocked, setUnlocked] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [requires2fa, setRequires2fa] = useState(false);
  const [lastAuthHash, setLastAuthHash] = useState("");

  const [folders, setFolders] = useState<VaultFolder[]>([]);
  const [ciphers, setCiphers] = useState<VaultCipher[]>([]);
  const [authAccounts, setAuthAccounts] = useState<AuthenticatorAccount[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<NavSection>("vault");
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [sendRoute, setSendRoute] = useState<{ id: string; key: string } | null>(() => {
    if (typeof window === "undefined") return null;
    const match = /^\/send\/([^/]+)$/.exec(window.location.pathname);
    if (!match) return null;
    return { id: match[1]!, key: window.location.hash.replace(/^#/, "") };
  });
  const [syncingVault, setSyncingVault] = useState(false);
  const sidebarCollapsed = prefs.sidebarCollapsed;
  const privacyMode = prefs.privacyMode;
  const autoLockMinutes = prefs.autoLockMinutes;
  const clipboardClearSeconds = prefs.clipboardClearSeconds;

  // Estado de cuenta atras visible del portapapeles
  const [clipboardRemaining, setClipboardRemaining] = useState<number>(0);
  const clipboardIntervalRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);

  const clearClipboardNow = useCallback(() => {
    if (clipboardIntervalRef.current) {
      window.clearInterval(clipboardIntervalRef.current);
      clipboardIntervalRef.current = null;
    }
    setClipboardRemaining(0);
    void navigator.clipboard?.writeText("").catch(() => undefined);
    pushToast({ message: t("vault.clipboardCleared") });
  }, [pushToast, t]);

  const handleLock = useCallback(() => {
    engineRef.current.lock();
    setUnlocked(false);
    setAuthMode("unlock");
    pushToast({ message: t("auth.vaultLockedToast") });
  }, [pushToast, t]);

  useEffect(() => {
    if (!unlocked || autoLockMinutes <= 0) return;
    const resetTimer = () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = window.setTimeout(
        () => handleLock(),
        autoLockMinutes * 60_000,
      );
    };
    resetTimer();
    const events = ["mousedown", "keydown", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [unlocked, autoLockMinutes, handleLock]);

  const copySecret = useCallback(
    (label: string, value: string) => {
      if (!value) return;
      void navigator.clipboard?.writeText(value);
      pushToast({
        message:
          clipboardClearSeconds > 0
            ? t("vault.copiedClipboard", { label, seconds: clipboardClearSeconds })
            : `${label} ${t("common.copied").toLowerCase()}.`,
      });
      if (clipboardIntervalRef.current) window.clearInterval(clipboardIntervalRef.current);
      if (clipboardClearSeconds <= 0) {
        setClipboardRemaining(0);
        return;
      }
      setClipboardRemaining(clipboardClearSeconds);
      clipboardIntervalRef.current = window.setInterval(() => {
        setClipboardRemaining((prev) => {
          if (prev <= 1) {
            if (clipboardIntervalRef.current) {
              window.clearInterval(clipboardIntervalRef.current);
              clipboardIntervalRef.current = null;
            }
            void navigator.clipboard?.writeText("").catch(() => undefined);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [pushToast, t, clipboardClearSeconds],
  );

  useEffect(() => {
    return () => {
      if (clipboardIntervalRef.current) window.clearInterval(clipboardIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleLock();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "u") {
        const current = ciphers.find((c) => c.id === selectedId);
        if (current?.data.login?.username) {
          e.preventDefault();
          copySecret(t("vault.username"), current.data.login.username);
        }
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        updatePrefs({ privacyMode: !privacyMode });
      } else if (
        e.key === "?" &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
        const current = ciphers.find((c) => c.id === selectedId);
        if (current?.data.login?.password) {
          e.preventDefault();
          copySecret(t("vault.password"), current.data.login.password);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlocked, ciphers, selectedId, handleLock, copySecret, t]);

  const persist = useCallback(
    async (
      nextFolders: VaultFolder[],
      nextCiphers: VaultCipher[],
      nextAuthAccounts: AuthenticatorAccount[] = authAccounts,
    ) => {
      await engineRef.current.persistEncryptedCache(
        lastAuthHash || loadEncryptedCache()?.authHashCheck || "local",
        nextFolders,
        nextCiphers,
        nextAuthAccounts,
      );
    },
    [lastAuthHash, authAccounts],
  );

  const handleRegister = async (payload: { email: string; name: string; password: string }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await engineRef.current.register({
        email: payload.email,
        name: payload.name,
        masterPassword: payload.password,
      });
      setFolders(res.folders);
      setCiphers(res.ciphers);
      setAuthAccounts(res.authenticatorAccounts);
      setSelectedId(res.ciphers[0]?.id ?? null);
      setLastAuthHash(loadEncryptedCache()?.authHashCheck ?? "");
      setUnlocked(true);
      pushToast({ message: t("auth.vaultCreatedToast") });
    } catch (err) {
      setAuthError((err as Error).message || t("auth.wrongPassword"));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (payload: {
    email: string;
    password: string;
    twoFactorMethod?: "totp" | "webauthn" | "recovery";
    twoFactorCode?: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await engineRef.current.loginOrUnlock({
        email: payload.email,
        masterPassword: payload.password,
        twoFactorMethod: payload.twoFactorMethod,
        twoFactorCode: payload.twoFactorCode,
      });
      setFolders(res.folders);
      setCiphers(res.ciphers);
      setAuthAccounts(res.authenticatorAccounts);
      setSelectedId(res.ciphers[0]?.id ?? null);
      setRequires2fa(false);
      setUnlocked(true);
    } catch (err) {
      const apiErr = err as { code?: string; message?: string };
      if (apiErr.code === "AUTH_2FA_REQUIRED") {
        setRequires2fa(true);
        setAuthError(t("auth.twoFactorPrompt"));
      } else {
        setAuthError(apiErr.message || t("auth.wrongPassword"));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSyncVault = async () => {
    setSyncingVault(true);
    try {
      const synced = await engineRef.current.syncFromServer(
        lastAuthHash || loadEncryptedCache()?.authHashCheck || "local",
        authAccounts,
      );
      if (synced) {
        setFolders(synced.folders);
        setCiphers(synced.ciphers);
        pushToast({
          message:
            locale === "en"
              ? `Vault synced (${synced.ciphers.length} items).`
              : `Bóveda sincronizada (${synced.ciphers.length} elementos).`,
        });
      }
    } finally {
      setSyncingVault(false);
    }
  };

  const handleSignOut = () => {
    engineRef.current.lock();
    clearEncryptedCache();
    setUnlocked(false);
    setFolders([]);
    setCiphers([]);
    setAuthAccounts([]);
    setAuthMode("login");
  };

  const paletteActions: CommandAction[] = useMemo(() => {
    const base: CommandAction[] = [
      {
        id: "cmd-lock",
        label: t("vault.lockNow"),
        shortcut: "Ctrl+L",
        icon: <Lock className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: handleLock,
      },
      {
        id: "cmd-auth2fa",
        label: t("auth2fa.title"),
        icon: <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: () => setSection("authenticator"),
      },
      {
        id: "cmd-gen",
        label: t("gen.title"),
        icon: <RefreshCw className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: () => setSection("generator"),
      },
      {
        id: "cmd-health",
        label: t("health.title"),
        icon: <Activity className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: () => setSection("health"),
      },
    ];

    const itemActions: CommandAction[] = ciphers
      .filter((c) => !c.deletedAt)
      .map((c) => ({
        id: `item-${c.id}`,
        label: c.data.name,
        subtitle: c.data.login?.username || c.type,
        icon: <KeyRound className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: () => {
          setSection("vault");
          setSelectedId(c.id);
        },
      }));

    return [...base, ...itemActions];
  }, [ciphers, handleLock, t]);

  const activeCipherCount = useMemo(
    () => ciphers.filter((c) => !c.deletedAt).length,
    [ciphers],
  );
  const totpAccountCount = useMemo(
    () =>
      authAccounts.length +
      ciphers.filter((c) => !c.deletedAt && Boolean(c.data.login?.totpSecret)).length,
    [authAccounts, ciphers],
  );

  if (sendRoute) {
    return (
      <SendViewer
        sendId={sendRoute.id}
        keyFragment={sendRoute.key}
        locale={locale}
        theme={theme}
        onLocaleChange={setLocale}
        onThemeChange={setTheme}
        onBackToVault={() => {
          window.history.replaceState(null, "", "/");
          setSendRoute(null);
        }}
      />
    );
  }

  if (!unlocked) {
    const cached = loadEncryptedCache();
    return (
      <AuthScreens
        mode={authMode}
        locale={locale}
        theme={theme}
        lockedEmail={engineRef.current.currentUser?.email ?? cached?.email}
        loading={authLoading}
        error={authError}
        requires2fa={requires2fa}
        onLocaleChange={setLocale}
        onThemeChange={setTheme}
        onSwitchMode={(m) => {
          setAuthMode(m);
          setAuthError(null);
          setRequires2fa(false);
        }}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onSignOut={handleSignOut}
      />
    );
  }

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: NavSection;
      label: string;
      icon: React.ComponentType<AnimatedIconProps>;
      badge?: number;
    }>;
  }> = [
    {
      title: locale === "en" ? "Vault" : "Bóveda",
      items: [
        {
          id: "vault",
          label: t("nav.vault"),
          icon: AnimatedShieldIcon,
          badge: activeCipherCount > 0 ? activeCipherCount : undefined,
        },
        {
          id: "authenticator",
          label: t("nav.authenticator"),
          icon: AnimatedShieldCheckIcon,
          badge: totpAccountCount > 0 ? totpAccountCount : undefined,
        },
        { id: "sends", label: t("nav.sends"), icon: AnimatedLinkIcon },
      ],
    },
    {
      title: locale === "en" ? "Tools" : "Herramientas",
      items: [
        { id: "generator", label: t("nav.generator"), icon: AnimatedRefreshIcon },
        { id: "health", label: t("nav.health"), icon: AnimatedActivityIcon },
        { id: "import_export", label: t("nav.importExport"), icon: AnimatedTransferIcon },
      ],
    },
    {
      title: locale === "en" ? "Manage" : "Gestión",
      items: [
        { id: "organizations", label: t("nav.organizations"), icon: AnimatedBuildingIcon },
        { id: "settings", label: t("nav.settings"), icon: AnimatedSettingsIcon },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const activeNavItem = allNavItems.find((n) => n.id === section) ?? allNavItems[0]!;
  const userEmail = engineRef.current.currentUser?.email ?? "";
  const userInitials = (userEmail.slice(0, 2) || "KL").toUpperCase();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#15271F] text-text">
      {/* Barra lateral izquierda fija estilo Bitwarden (bit-side-nav) */}
      <nav
        aria-label="Klaveo"
        className={`flex shrink-0 flex-col bg-[#15271F] text-[#E4EEE8] transition-all duration-200 ${
          sidebarCollapsed ? "w-[64px]" : "w-[244px]"
        }`}
      >
        {/* Cabecera de marca Klaveo */}
        <div
          className={`flex h-14 items-center border-b border-[#264236] ${
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-3.5"
          }`}
        >
          {!sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSection("vault")}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              <KlaveoLogo
                size={24}
                showWordmark
                wordmarkClassName="text-[#FFFFFF] font-semibold tracking-tight text-[17px]"
              />
              <span className="rounded bg-[#1B3228] border border-[#264236] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-[#7CCBA2]">
                VAULT
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => updatePrefs({ sidebarCollapsed: false })}
              title="Klaveo"
              className="flex h-9 w-9 items-center justify-center rounded-control hover:bg-[#1B3228] cursor-pointer"
            >
              <KlaveoLogo size={22} />
            </button>
          )}
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => updatePrefs({ sidebarCollapsed: true })}
              aria-label={t("nav.collapseSidebar")}
              title={t("nav.collapseSidebar")}
              className="flex h-7 w-7 items-center justify-center rounded-control text-[#93AB9D] hover:bg-[#1B3228] hover:text-[#FFFFFF] cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Boton de busqueda rapida (Ctrl+K) dentro de la sidebar */}
        <div className="px-2.5 pt-3 pb-1">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Ctrl+K"
            className={`flex h-9 w-full items-center rounded-control border border-[#264236] bg-[#0F1D17] text-[12.5px] text-[#93AB9D] transition-colors hover:border-[#2E8B62] hover:text-[#E4EEE8] cursor-pointer ${
              sidebarCollapsed ? "justify-center px-0" : "justify-between px-2.5"
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#7CCBA2]" strokeWidth={1.7} />
              {!sidebarCollapsed && (
                <span className="truncate">
                  {locale === "en" ? "Quick search..." : "Búsqueda rápida..."}
                </span>
              )}
            </span>
            {!sidebarCollapsed && (
              <kbd className="rounded border border-[#264236] bg-[#15271F] px-1.5 py-0.5 font-mono text-[10px] text-[#7CCBA2]">
                Ctrl+K
              </kbd>
            )}
          </button>
        </div>

        {/* Navegacion agrupada estilo Bitwarden */}
        <div className="flex flex-1 flex-col gap-3.5 p-2.5 overflow-y-auto">
          {navGroups.map((group, groupIdx) => (
            <div key={group.title} className="flex flex-col gap-0.5">
              {!sidebarCollapsed ? (
                <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#7C9A8A]">
                  {group.title}
                </div>
              ) : (
                groupIdx > 0 && <div className="mx-2 my-1 h-px bg-[#264236]" />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => setSection(item.id)}
                    onMouseEnter={() => setHoveredNav(item.id)}
                    onMouseLeave={() => setHoveredNav(null)}
                    className={`relative flex h-9 items-center rounded-control text-[13px] transition-colors cursor-pointer ${
                      sidebarCollapsed ? "justify-center px-0" : "justify-between gap-2.5 px-2.5"
                    } ${
                      active
                        ? "bg-[#2E8B62] text-[#FFFFFF] font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-[#7CCBA2]"
                        : "text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#FFFFFF]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className="h-4 w-4 shrink-0"
                        strokeWidth={1.65}
                        animate={hoveredNav === item.id}
                      />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && item.badge !== undefined && (
                      <span
                        className={`rounded-pill px-1.5 py-0.5 font-mono text-[10.5px] leading-none ${
                          active
                            ? "bg-[#15271F]/35 text-[#FFFFFF]"
                            : "bg-[#1B3228] text-[#93AB9D] border border-[#264236]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Pie de sidebar: estado criptografico + acciones de sesion */}
        <div className="border-t border-[#264236] p-2.5 flex flex-col gap-1.5">
          {!sidebarCollapsed && (
            <div className="flex items-center justify-between rounded-control border border-[#264236] bg-[#0F1D17] px-2.5 py-1.5 text-[11px]">
              <span className="flex items-center gap-1.5 text-[#C5D6CC]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    engineRef.current.offlineMode ? "bg-[#5AA3C7]" : "bg-[#7CCBA2]"
                  }`}
                />
                {engineRef.current.offlineMode
                  ? t("common.localEncrypted")
                  : locale === "en"
                    ? "Synced · AES-256"
                    : "Sincronizado · AES-256"}
              </span>
              {!engineRef.current.offlineMode && (
                <button
                  type="button"
                  onClick={() => void handleSyncVault()}
                  disabled={syncingVault}
                  title={locale === "en" ? "Sync now" : "Sincronizar ahora"}
                  className="text-[#7CCBA2] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingVault ? "animate-spin" : ""}`}
                    strokeWidth={1.7}
                  />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-0.5">
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => updatePrefs({ sidebarCollapsed: false })}
                aria-label={t("nav.expandSidebar")}
                title={t("nav.expandSidebar")}
                className="flex h-9 items-center justify-center rounded-control text-[#93AB9D] hover:bg-[#1B3228] hover:text-[#FFFFFF] cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.6} />
              </button>
            )}
            <button
              type="button"
              onClick={handleLock}
              onMouseEnter={() => setHoveredNav("lock")}
              onMouseLeave={() => setHoveredNav(null)}
              title={`${t("vault.lock")} (Ctrl+L)`}
              className={`flex h-9 items-center rounded-control text-[13px] text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#FFFFFF] cursor-pointer ${
                sidebarCollapsed ? "justify-center px-0" : "justify-between px-2.5"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <AnimatedLockIcon
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.6}
                  animate={hoveredNav === "lock"}
                />
                {!sidebarCollapsed && <span>{t("vault.lock")}</span>}
              </span>
              {!sidebarCollapsed && (
                <kbd className="font-mono text-[10px] text-[#7C9A8A]">Ctrl+L</kbd>
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              onMouseEnter={() => setHoveredNav("signout")}
              onMouseLeave={() => setHoveredNav(null)}
              title={t("auth.signOut")}
              className={`flex h-9 items-center gap-2.5 rounded-control text-[13px] text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#E0675F] cursor-pointer ${
                sidebarCollapsed ? "justify-center px-0" : "px-2.5"
              }`}
            >
              <AnimatedLogOutIcon
                className="h-4 w-4 shrink-0"
                strokeWidth={1.6}
                animate={hoveredNav === "signout"}
              />
              {!sidebarCollapsed && <span>{t("auth.signOut")}</span>}
            </button>
          </div>
        </div>
      </nav>

      {/* Marco principal redondeado estilo Bitwarden (bit-layout) */}
      <div className="flex flex-1 flex-col overflow-hidden bg-bg lg:mt-2 lg:rounded-tl-[14px] lg:border-l lg:border-t lg:border-border">
        {/* Barra superior de pagina estilo Bitwarden */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-text">
              {activeNavItem.label}
            </h1>
            {activeNavItem.badge !== undefined && (
              <Badge variant="neutral">{activeNavItem.badge}</Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updatePrefs({ privacyMode: !privacyMode })}
              title={
                locale === "en"
                  ? "Privacy blur mode (Ctrl+Shift+B)"
                  : "Modo privacidad (Ctrl+Shift+B)"
              }
              className={`flex h-8 w-8 items-center justify-center rounded-control border transition-colors cursor-pointer ${
                privacyMode
                  ? "border-primary bg-primary/15 text-accent"
                  : "border-border bg-bg text-muted hover:text-text"
              }`}
            >
              {privacyMode ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title={locale === "en" ? "Keyboard shortcuts (?)" : "Atajos de teclado (?)"}
              className="flex h-8 w-8 items-center justify-center rounded-control border border-border bg-bg text-muted hover:text-text cursor-pointer"
            >
              <Keyboard className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <LocaleToggle locale={locale} onChange={setLocale} />
            <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
            {userEmail && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-pill border border-border bg-bg pl-1 pr-2.5 py-0.5 hover:border-primary transition-colors cursor-pointer"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-[#FFFFFF]">
                    {userInitials}
                  </span>
                  <span className="hidden sm:inline max-w-[150px] truncate text-[12px] text-text">
                    {userEmail}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                </button>
                {accountMenuOpen && (
                  <div
                    onMouseLeave={() => setAccountMenuOpen(false)}
                    className="absolute right-0 top-10 z-50 w-56 rounded-panel border border-border bg-surface p-1.5 shadow-elevated text-[12.5px]"
                  >
                    <div className="border-b border-border px-2.5 py-2 mb-1">
                      <div className="font-semibold text-text truncate">{userEmail}</div>
                      <div className="text-[11px] text-accent">Klaveo · Zero-Knowledge</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setSection("settings");
                      }}
                      className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-text hover:bg-raised cursor-pointer"
                    >
                      <span>{t("nav.settings")}</span>
                    </button>
                    {!engineRef.current.offlineMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void handleSyncVault();
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-text hover:bg-raised cursor-pointer"
                      >
                        <span>{locale === "en" ? "Sync vault now" : "Sincronizar bóveda"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        handleLock();
                      }}
                      className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-text hover:bg-raised cursor-pointer"
                    >
                      <span>{t("vault.lock")}</span>
                    </button>
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        handleSignOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-danger hover:bg-raised cursor-pointer"
                    >
                      <span>{t("auth.signOut")}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="relative flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {section === "vault" && (
            <AnimatedPage pageKey="vault" className="h-full">
              <VaultWorkspace
                locale={locale}
                folders={folders}
                ciphers={ciphers}
                selectedId={selectedId}
                privacyMode={privacyMode}
                compactDensity={prefs.compactDensity}
                onSelectId={setSelectedId}
                onCopySecret={copySecret}
                onOpenCommandPalette={() => setPaletteOpen(true)}
                onCreateFolder={(name) => {
                  const newFolder: VaultFolder = { id: crypto.randomUUID(), name };
                  const next = [...folders, newFolder];
                  setFolders(next);
                  void persist(next, ciphers);
                  void engineRef.current.syncCreateFolder(newFolder);
                  pushToast({ message: t("vault.folderCreatedToast", { name }) });
                }}
                onSaveCipher={(updated) => {
                  const exists = ciphers.some((c) => c.id === updated.id);
                  const next = exists
                    ? ciphers.map((c) => (c.id === updated.id ? updated : c))
                    : [updated, ...ciphers];
                  setCiphers(next);
                  setSelectedId(updated.id);
                  void persist(folders, next);
                  void engineRef.current.syncSaveCipher(updated, !exists);
                  pushToast({ message: t("vault.savedToast") });
                }}
                onTrashCipher={(id) => {
                  const prevCiphers = ciphers;
                  const next = ciphers.map((c) =>
                    c.id === id ? { ...c, deletedAt: new Date().toISOString() } : c,
                  );
                  setCiphers(next);
                  void persist(folders, next);
                  void engineRef.current.syncTrashCipher(id);
                  pushToast({
                    message: t("vault.trashedToast"),
                    undoLabel: t("common.undo"),
                    onUndo: () => {
                      setCiphers(prevCiphers);
                      void persist(folders, prevCiphers);
                      void engineRef.current.syncRestoreCipher(id);
                    },
                  });
                }}
                onRestoreCipher={(id) => {
                  const next = ciphers.map((c) => (c.id === id ? { ...c, deletedAt: null } : c));
                  setCiphers(next);
                  void persist(folders, next);
                  void engineRef.current.syncRestoreCipher(id);
                  pushToast({ message: t("vault.restoredToast") });
                }}
                onDeletePermanent={(id) => {
                  const next = ciphers.filter((c) => c.id !== id);
                  setCiphers(next);
                  setSelectedId(null);
                  void persist(folders, next);
                  void engineRef.current.syncDeleteCipherPermanent(id);
                  pushToast({ message: t("vault.deletedToast") });
                }}
                onEmptyTrash={() => {
                  const trashed = ciphers.filter((c) => Boolean(c.deletedAt));
                  const next = ciphers.filter((c) => !c.deletedAt);
                  setCiphers(next);
                  setSelectedId(null);
                  void persist(folders, next);
                  for (const item of trashed) {
                    void engineRef.current.syncDeleteCipherPermanent(item.id);
                  }
                  pushToast({ message: t("vault.deletedToast") });
                }}
              />
            </AnimatedPage>
          )}

          {section === "authenticator" && (
            <AnimatedPage pageKey="authenticator">
              <AuthenticatorView
                locale={locale}
                ciphers={ciphers}
                standaloneAccounts={authAccounts}
                onAddAccounts={(added) => {
                  const next = [...added, ...authAccounts];
                  setAuthAccounts(next);
                  void persist(folders, ciphers, next);
                }}
                onTogglePin={(id) => {
                  const next = authAccounts.map((a) =>
                    a.id === id ? { ...a, pinned: !a.pinned } : a,
                  );
                  setAuthAccounts(next);
                  void persist(folders, ciphers, next);
                }}
                onRemoveStandalone={(id) => {
                  const next = authAccounts.filter((a) => a.id !== id);
                  setAuthAccounts(next);
                  void persist(folders, ciphers, next);
                  pushToast({ message: t("auth2fa.removedToast") });
                }}
                onOpenVaultCipher={(cipherId) => {
                  setSelectedId(cipherId);
                  setSection("vault");
                }}
                onCopySecret={copySecret}
                onNotify={(msg) => pushToast({ message: msg })}
              />
            </AnimatedPage>
          )}

          {section === "generator" && (
            <AnimatedPage pageKey="generator">
              <GeneratorView
                locale={locale}
                defaultLength={prefs.generatorLength}
                defaultWords={prefs.generatorWords}
                onDefaultsChange={(patch) => updatePrefs(patch)}
                onCopy={copySecret}
              />
            </AnimatedPage>
          )}

          {section === "health" && (
            <AnimatedPage pageKey="health">
              <HealthReportView
                locale={locale}
                ciphers={ciphers}
                onOpenCipher={(id) => {
                  setSelectedId(id);
                  setSection("vault");
                }}
              />
            </AnimatedPage>
          )}

          {section === "sends" && (
            <AnimatedPage pageKey="sends">
              <SendsView
                locale={locale}
                onCopy={copySecret}
                onCreateSend={(payload) => engineRef.current.createEncryptedSend(payload)}
              />
            </AnimatedPage>
          )}

          {section === "import_export" && (
            <AnimatedPage pageKey="import_export">
              <ImportExportView
                locale={locale}
                ciphers={ciphers}
                folders={folders}
                policies={engineRef.current.policies}
                onNotify={(msg) => pushToast({ message: msg })}
                onImportItems={(imported) => {
                  const folderMap = new Map(folders.map((f) => [f.name.toLowerCase(), f.id]));
                  const nextFolders = [...folders];
                  const newCiphers: VaultCipher[] = imported.map((item) => {
                    let folderId: string | null = null;
                    if (item.folderName) {
                      const existingId = folderMap.get(item.folderName.toLowerCase());
                      if (existingId) {
                        folderId = existingId;
                      } else {
                        folderId = crypto.randomUUID();
                        folderMap.set(item.folderName.toLowerCase(), folderId);
                        nextFolders.push({ id: folderId, name: item.folderName });
                      }
                    }
                    return {
                      id: crypto.randomUUID(),
                      type: item.type,
                      folderId,
                      orgId: null,
                      favorite: Boolean(item.favorite),
                      deletedAt: null,
                      revision: 1,
                      updatedAt: new Date().toISOString(),
                      data: item.data,
                    };
                  });
                  const merged = [...newCiphers, ...ciphers];
                  setFolders(nextFolders);
                  setCiphers(merged);
                  void persist(nextFolders, merged);
                  for (const nc of newCiphers) {
                    void engineRef.current.syncSaveCipher(nc, true);
                  }
                }}
              />
            </AnimatedPage>
          )}

          {section === "organizations" && (
            <AnimatedPage pageKey="organizations">
              <OrganizationsView locale={locale} onNotify={(msg) => pushToast({ message: msg })} />
            </AnimatedPage>
          )}

          {section === "settings" && (
            <AnimatedPage pageKey="settings">
              <SettingsView
                email={engineRef.current.currentUser?.email ?? ""}
                theme={theme}
                locale={locale}
                prefs={prefs}
                twoFactorEnabled={engineRef.current.currentUser?.twoFactorEnabled ?? false}
                kdfParams={engineRef.current.currentUser?.kdfParams}
                publicKey={engineRef.current.currentUser?.publicKey}
                cacheIntegrityVerified={engineRef.current.cacheIntegrityVerified}
                onGenerateRecoveryKit={(pw) => engineRef.current.generateRecoveryKit(pw)}
                onEnableTotp={() => engineRef.current.sdk.enableTotp()}
                onVerifyTotp={async (code) => {
                  const res = await engineRef.current.sdk.verifyTotp(code);
                  if (engineRef.current.currentUser) {
                    engineRef.current.currentUser.twoFactorEnabled = res.enabled;
                  }
                  return res;
                }}
                onDisableTotp={async () => {
                  await engineRef.current.sdk.disableTotp();
                  if (engineRef.current.currentUser) {
                    engineRef.current.currentUser.twoFactorEnabled = false;
                  }
                }}
                onThemeChange={setTheme}
                onLocaleChange={setLocale}
                onUpdatePrefs={(patch) => {
                  updatePrefs(patch);
                  pushToast({
                    message:
                      locale === "en"
                        ? "Preferences saved."
                        : locale === "ca"
                          ? "Preferències desades."
                          : "Configuración guardada.",
                  });
                }}
                onResetPrefs={() => {
                  setPrefs(resetWebPreferences());
                  pushToast({
                    message:
                      locale === "en"
                        ? "Preferences restored to defaults."
                        : "Preferencias restablecidas.",
                  });
                }}
                onNotify={(msg) => pushToast({ message: msg })}
              />
            </AnimatedPage>
          )}
        </AnimatePresence>

        {/* Pildora flotante animada de cuenta atras de borrado de portapapeles */}
        <AnimatePresence>
          {clipboardRemaining > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
              className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 flex items-center gap-3 rounded-pill border border-border klaveo-glass px-4 py-2 text-[12px] text-text shadow-elevated"
            >
              <ClipboardCheck className="h-4 w-4 text-accent shrink-0" strokeWidth={1.6} />
              <span className="text-secret">
                {t("vault.clipboardCountdown", { seconds: clipboardRemaining })}
              </span>
              <button
                type="button"
                onClick={clearClipboardNow}
                className="inline-flex items-center gap-1 rounded-pill bg-raised px-2.5 py-0.5 text-[11px] font-medium text-accent hover:text-text cursor-pointer"
              >
                <X className="h-3 w-3" strokeWidth={1.8} />
                {t("vault.clearClipboardNow")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        actions={paletteActions}
        placeholder={t("vault.palettePlaceholder")}
      />

      <Dialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        title={locale === "en" ? "Keyboard shortcuts" : "Atajos de teclado"}
        description={
          locale === "en"
            ? "Navigate and copy secrets without touching the mouse."
            : "Navega y copia secretos sin soltar el teclado."
        }
      >
        <div className="divide-y divide-border rounded-card border border-border bg-bg text-[13px]">
          {[
            {
              keys: "Ctrl + K",
              label: locale === "en" ? "Command palette" : "Paleta de comandos y búsqueda",
            },
            {
              keys: "Ctrl + Shift + U",
              label: t("vault.copyUsername"),
            },
            {
              keys: "Ctrl + Shift + P",
              label: t("vault.copyPassword"),
            },
            {
              keys: "Ctrl + Shift + B",
              label:
                locale === "en"
                  ? "Toggle privacy blur mode"
                  : "Activar / desactivar modo privacidad",
            },
            {
              keys: "Ctrl + L",
              label: t("vault.lockNow"),
            },
            {
              keys: "?",
              label: locale === "en" ? "Show this dialog" : "Mostrar esta ayuda de atajos",
            },
          ].map((row) => (
            <div key={row.keys} className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-text">{row.label}</span>
              <kbd className="rounded-control border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-accent text-secret">
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}

export const App: React.FC = () => (
  <KlaveoMotionProvider>
    <ToastProvider>
      <KlaveoWebAppInner />
    </ToastProvider>
  </KlaveoMotionProvider>
);
