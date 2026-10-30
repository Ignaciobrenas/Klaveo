// Aplicacion principal del cliente web Klaveo: barra lateral colapsable, atajos globales, auto-bloqueo y portapapeles
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Building2,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  Shield,
} from "lucide-react";
import { detectBrowserLocale, type Locale, translate } from "@klaveo/shared";
import {
  applyTheme,
  Badge,
  type CommandAction,
  CommandPalette,
  KlaveoLogo,
  loadStoredTheme,
  type ThemeMode,
  ToastProvider,
  useToast,
} from "@klaveo/ui";
import { AuthScreens } from "./components/AuthScreens.js";
import { GeneratorView } from "./components/GeneratorView.js";
import { HealthReportView } from "./components/HealthReportView.js";
import {
  ImportExportView,
  OrganizationsView,
  SendsView,
  SettingsView,
} from "./components/SecondaryViews.js";
import { VaultWorkspace } from "./components/VaultWorkspace.js";
import {
  clearEncryptedCache,
  ClientVaultEngine,
  loadEncryptedCache,
  type VaultCipher,
  type VaultFolder,
} from "./state/vaultStore.js";

type NavSection =
  | "vault"
  | "generator"
  | "health"
  | "sends"
  | "import_export"
  | "organizations"
  | "settings";

const CLIPBOARD_CLEAR_SECONDS = 30;

function KlaveoWebAppInner() {
  const { pushToast } = useToast();
  const engineRef = useRef(new ClientVaultEngine("/api"));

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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<NavSection>("vault");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>(() => loadStoredTheme());
  const [locale, setLocale] = useState<Locale>(() =>
    detectBrowserLocale(typeof navigator !== "undefined" ? navigator.language : "es"),
  );
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);

  const clipboardTimerRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleLock = useCallback(() => {
    engineRef.current.lock();
    setUnlocked(false);
    setAuthMode("unlock");
    pushToast({ message: "Boveda bloqueada. Las claves se han borrado de la memoria." });
  }, [pushToast]);

  // Bloqueo automatico por inactividad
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

  // Copia al portapapeles con borrado automatico tras 30 s
  const copySecret = useCallback(
    (label: string, value: string) => {
      if (!value) return;
      void navigator.clipboard?.writeText(value);
      pushToast({
        message: `${label} copiado. Se borrara del portapapeles en ${CLIPBOARD_CLEAR_SECONDS} s.`,
      });
      if (clipboardTimerRef.current) window.clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = window.setTimeout(() => {
        void navigator.clipboard?.writeText("").catch(() => undefined);
      }, CLIPBOARD_CLEAR_SECONDS * 1000);
    },
    [pushToast],
  );

  // Atajos de teclado globales: Ctrl+K, Ctrl+Shift+U, Ctrl+Shift+P, Ctrl+L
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
          copySecret("Usuario", current.data.login.username);
        }
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
        const current = ciphers.find((c) => c.id === selectedId);
        if (current?.data.login?.password) {
          e.preventDefault();
          copySecret("Contraseña", current.data.login.password);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlocked, ciphers, selectedId, handleLock, copySecret]);

  const persist = useCallback(
    async (nextFolders: VaultFolder[], nextCiphers: VaultCipher[]) => {
      await engineRef.current.persistEncryptedCache(
        lastAuthHash || loadEncryptedCache()?.authHashCheck || "local",
        nextFolders,
        nextCiphers,
      );
    },
    [lastAuthHash],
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
      setSelectedId(res.ciphers[0]?.id ?? null);
      setLastAuthHash(loadEncryptedCache()?.authHashCheck ?? "");
      setUnlocked(true);
      pushToast({ message: "Boveda creada y cifrada con AES-256-GCM." });
    } catch (err) {
      setAuthError((err as Error).message || "No se pudo crear la cuenta.");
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
      setSelectedId(res.ciphers[0]?.id ?? null);
      setRequires2fa(false);
      setUnlocked(true);
    } catch (err) {
      const apiErr = err as { code?: string; message?: string };
      if (apiErr.code === "AUTH_2FA_REQUIRED") {
        setRequires2fa(true);
        setAuthError("Introduce el codigo de verificacion en dos pasos.");
      } else {
        setAuthError(apiErr.message || "Error al desbloquear la boveda.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = () => {
    engineRef.current.lock();
    clearEncryptedCache();
    setUnlocked(false);
    setFolders([]);
    setCiphers([]);
    setAuthMode("login");
  };

  const paletteActions: CommandAction[] = useMemo(() => {
    const base: CommandAction[] = [
      {
        id: "cmd-lock",
        label: "Bloquear boveda ahora",
        shortcut: "Ctrl+L",
        icon: <Lock className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: handleLock,
      },
      {
        id: "cmd-gen",
        label: "Abrir generador de contraseñas",
        icon: <RefreshCw className="h-4 w-4" strokeWidth={1.5} />,
        onSelect: () => setSection("generator"),
      },
      {
        id: "cmd-health",
        label: "Ver informe de salud",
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
  }, [ciphers, handleLock]);

  if (!unlocked) {
    const cached = loadEncryptedCache();
    return (
      <AuthScreens
        mode={authMode}
        locale={locale}
        lockedEmail={engineRef.current.currentUser?.email ?? cached?.email}
        loading={authLoading}
        error={authError}
        requires2fa={requires2fa}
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

  const navItems: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
    { id: "vault", label: translate(locale, "nav.vault"), icon: Shield },
    { id: "generator", label: translate(locale, "nav.generator"), icon: RefreshCw },
    { id: "health", label: translate(locale, "nav.health"), icon: Activity },
    { id: "sends", label: translate(locale, "nav.sends"), icon: Link2 },
    { id: "import_export", label: translate(locale, "nav.importExport"), icon: ArrowLeftRight },
    { id: "organizations", label: translate(locale, "nav.organizations"), icon: Building2 },
    { id: "settings", label: translate(locale, "nav.settings"), icon: Settings },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-bg text-text">
      {/* Barra lateral fija 240 px colapsable a 56 px */}
      <nav
        aria-label="Navegacion principal"
        className={`flex shrink-0 flex-col border-r border-border bg-surface transition-all duration-150 ${
          sidebarCollapsed ? "w-[56px]" : "w-[240px]"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-3">
          {!sidebarCollapsed && <KlaveoLogo size={22} showWordmark />}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? "Expandir barra lateral" : "Colapsar barra lateral"}
            className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-1 p-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => setSection(item.id)}
                className={`flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] transition-colors cursor-pointer ${
                  active
                    ? "bg-raised text-text font-medium"
                    : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>

        <div className="border-t border-border p-2 flex flex-col gap-1">
          {!sidebarCollapsed && engineRef.current.offlineMode && (
            <div className="px-2 pb-1">
              <Badge variant="info">Cifrado local</Badge>
            </div>
          )}
          <button
            type="button"
            onClick={handleLock}
            title={translate(locale, "vault.lock")}
            className="flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            <Lock className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            {!sidebarCollapsed && <span>{translate(locale, "vault.lock")}</span>}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            title={translate(locale, "auth.signOut")}
            className="flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] text-muted hover:bg-raised hover:text-danger cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            {!sidebarCollapsed && <span>{translate(locale, "auth.signOut")}</span>}
          </button>
        </div>
      </nav>

      {/* Area de contenido principal */}
      <main className="flex-1 overflow-y-auto">
        {section === "vault" && (
          <VaultWorkspace
            locale={locale}
            folders={folders}
            ciphers={ciphers}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            onCopySecret={copySecret}
            onOpenCommandPalette={() => setPaletteOpen(true)}
            onCreateFolder={(name) => {
              const next = [...folders, { id: crypto.randomUUID(), name }];
              setFolders(next);
              void persist(next, ciphers);
              pushToast({ message: `Carpeta "${name}" creada.` });
            }}
            onSaveCipher={(updated) => {
              const exists = ciphers.some((c) => c.id === updated.id);
              const next = exists
                ? ciphers.map((c) => (c.id === updated.id ? updated : c))
                : [updated, ...ciphers];
              setCiphers(next);
              setSelectedId(updated.id);
              void persist(folders, next);
              pushToast({ message: "Cambios guardados y cifrados." });
            }}
            onTrashCipher={(id) => {
              const prevCiphers = ciphers;
              const next = ciphers.map((c) =>
                c.id === id ? { ...c, deletedAt: new Date().toISOString() } : c,
              );
              setCiphers(next);
              void persist(folders, next);
              pushToast({
                message: "Elemento movido a la papelera.",
                undoLabel: "Deshacer",
                onUndo: () => {
                  setCiphers(prevCiphers);
                  void persist(folders, prevCiphers);
                },
              });
            }}
            onRestoreCipher={(id) => {
              const next = ciphers.map((c) => (c.id === id ? { ...c, deletedAt: null } : c));
              setCiphers(next);
              void persist(folders, next);
              pushToast({ message: "Elemento restaurado." });
            }}
            onDeletePermanent={(id) => {
              const next = ciphers.filter((c) => c.id !== id);
              setCiphers(next);
              setSelectedId(null);
              void persist(folders, next);
              pushToast({ message: "Elemento eliminado definitivamente." });
            }}
          />
        )}

        {section === "generator" && <GeneratorView onCopy={copySecret} />}

        {section === "health" && (
          <HealthReportView
            ciphers={ciphers}
            onOpenCipher={(id) => {
              setSelectedId(id);
              setSection("vault");
            }}
          />
        )}

        {section === "sends" && <SendsView onCopy={copySecret} />}

        {section === "import_export" && (
          <ImportExportView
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
            }}
          />
        )}

        {section === "organizations" && (
          <OrganizationsView onNotify={(msg) => pushToast({ message: msg })} />
        )}

        {section === "settings" && (
          <SettingsView
            email={engineRef.current.currentUser?.email ?? ""}
            theme={theme}
            locale={locale}
            autoLockMinutes={autoLockMinutes}
            onThemeChange={setTheme}
            onLocaleChange={setLocale}
            onAutoLockChange={setAutoLockMinutes}
            onNotify={(msg) => pushToast({ message: msg })}
          />
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        actions={paletteActions}
      />
    </div>
  );
}

export const App: React.FC = () => (
  <ToastProvider>
    <KlaveoWebAppInner />
  </ToastProvider>
);
