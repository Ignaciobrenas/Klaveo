// Consola de opciones de la extension Klaveo: diseño arquitectonico en 2 columnas con estado en vivo,
// validacion segura de URL, test de conexion, PIN cifrado, dominios excluidos, atajos e import/export
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Ban,
  Check,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sliders,
  Trash2,
  Unlock,
  Upload,
  Wifi,
} from "lucide-react";
import { type ExtensionSettings, migrateExtensionSettings, translate } from "@klaveo/shared";
import {
  Banner,
  Button,
  Input,
  KlaveoLogo,
  LocaleToggle,
  PasswordField,
  Select,
  Switch,
  ThemeToggle,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import type {
  ExtensionMessage,
  ExtensionStatusResponse,
  TestConnectionResponse,
} from "../../lib/messages";
import "../style.css";

type OptionsSectionId = "security" | "autofill" | "excluded" | "shortcuts" | "appearance";

function OptionsApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const [settings, setSettings] = useState<ExtensionSettings>(() => migrateExtensionSettings({}));
  const [serverUrlDraft, setServerUrlDraft] = useState("http://localhost:3000");
  const [serverUrlError, setServerUrlError] = useState<string | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<TestConnectionResponse | null>(null);

  const [vaultStatus, setVaultStatus] = useState<ExtensionStatusResponse | null>(null);
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  const [excludedDomains, setExcludedDomains] = useState<string[]>([]);
  const [newDomainDraft, setNewDomainDraft] = useState("");

  const [activeNav, setActiveNav] = useState<OptionsSectionId>("security");
  const [query, setQuery] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const isEn = locale === "en";
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  const flashNotice = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  const flashError = (msg: string) => {
    setSavedNotice(null);
    setErrorNotice(msg);
    window.setTimeout(() => setErrorNotice(null), 4000);
  };

  const refreshStatus = async () => {
    try {
      const [st, excl] = (await Promise.all([
        browser.runtime.sendMessage({ type: "GET_STATUS" } satisfies ExtensionMessage),
        browser.runtime.sendMessage({ type: "GET_EXCLUDED_DOMAINS" } satisfies ExtensionMessage),
      ])) as [ExtensionStatusResponse, { domains?: string[] }];
      setVaultStatus(st);
      setExcludedDomains(excl?.domains ?? []);
    } catch {
      // Ignorar si el SW aun esta despertando
    }
  };

  useEffect(() => {
    void (async () => {
      const loaded = (await browser.runtime.sendMessage({
        type: "GET_SETTINGS",
      } satisfies ExtensionMessage)) as ExtensionSettings;
      const migrated = migrateExtensionSettings(loaded);
      setSettings(migrated);
      setServerUrlDraft(migrated.serverUrl);
      setTheme(migrated.theme);
      setLocale(migrated.locale);
      await refreshStatus();
    })();
  }, []);

  const persist = async (next: ExtensionSettings, notice?: string) => {
    const validated = migrateExtensionSettings(next);
    setSettings(validated);
    setTheme(validated.theme);
    setLocale(validated.locale);
    await browser.runtime.sendMessage({
      type: "UPDATE_SETTINGS",
      settings: validated,
    } satisfies ExtensionMessage);
    flashNotice(notice ?? t("ext.settingsSaved"));
  };

  const handleSaveServerUrl = async () => {
    const clean = serverUrlDraft.trim().replace(/\/+$/, "");
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setServerUrlError(
          isEn ? "URL must start with https:// or http://" : "La URL debe empezar por https:// o http://",
        );
        return;
      }
      setServerUrlError(null);
      setServerUrlDraft(clean);
      await persist({ ...settings, serverUrl: clean });
    } catch {
      setServerUrlError(isEn ? "Enter a valid server URL." : "Introduce una URL de servidor válida.");
    }
  };

  const handleTestConnection = async () => {
    const clean = serverUrlDraft.trim().replace(/\/+$/, "");
    setTestingConn(true);
    setConnResult(null);
    setServerUrlError(null);
    try {
      const res = (await browser.runtime.sendMessage({
        type: "TEST_SERVER_CONNECTION",
        serverUrl: clean,
      } satisfies ExtensionMessage)) as TestConnectionResponse;
      setConnResult(res);
    } finally {
      setTestingConn(false);
    }
  };

  const handleTogglePin = async (enabled: boolean) => {
    setPinError(null);
    if (!enabled) {
      await browser.runtime.sendMessage({ type: "CLEAR_PIN" } satisfies ExtensionMessage);
      setSettings((prev) => ({ ...prev, pinUnlockEnabled: false }));
      setShowPinForm(false);
      setPinValue("");
      setPinConfirm("");
      await refreshStatus();
      flashNotice(isEn ? "PIN unlock disabled." : "Desbloqueo con PIN desactivado.");
      return;
    }
    if (!vaultStatus?.unlocked) {
      flashError(
        isEn
          ? "Unlock your vault from the extension popup first to set up a PIN."
          : "Desbloquea primero la bóveda desde el icono de la extensión para configurar un PIN.",
      );
      return;
    }
    setShowPinForm(true);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (pinValue.trim().length < 4) {
      setPinError(
        isEn ? "PIN must be at least 4 characters." : "El PIN debe tener al menos 4 caracteres.",
      );
      return;
    }
    if (pinValue !== pinConfirm) {
      setPinError(isEn ? "PIN confirmation does not match." : "Los PIN introducidos no coinciden.");
      return;
    }
    setPinSaving(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: "SET_PIN",
        pin: pinValue.trim(),
      } satisfies ExtensionMessage)) as { ok: boolean; error?: string };
      if (!res.ok) {
        setPinError(res.error || (isEn ? "Could not save PIN." : "No se pudo guardar el PIN."));
        return;
      }
      setSettings((prev) => ({ ...prev, pinUnlockEnabled: true }));
      setShowPinForm(false);
      setPinValue("");
      setPinConfirm("");
      await refreshStatus();
      flashNotice(
        isEn
          ? "Encrypted PIN unlock enabled (PBKDF2 + AES-256-GCM)."
          : "Desbloqueo con PIN cifrado activado (PBKDF2 + AES-256-GCM).",
      );
    } finally {
      setPinSaving(false);
    }
  };

  const handleAddExcludedDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainDraft.trim()) return;
    const res = (await browser.runtime.sendMessage({
      type: "ADD_EXCLUDED_DOMAIN",
      domainOrUrl: newDomainDraft.trim(),
    } satisfies ExtensionMessage)) as { ok: boolean; domain?: string; domains?: string[] };
    if (!res.ok) {
      flashError(
        isEn ? "Enter a valid domain (e.g. intranet.company.com)." : "Introduce un dominio válido (ej. intranet.empresa.es).",
      );
      return;
    }
    setExcludedDomains(res.domains ?? []);
    setNewDomainDraft("");
    flashNotice(
      isEn ? `Excluded ${res.domain ?? "domain"}.` : `Dominio ${res.domain ?? ""} excluido.`,
    );
  };

  const handleRemoveExcludedDomain = async (domain: string) => {
    const res = (await browser.runtime.sendMessage({
      type: "REMOVE_EXCLUDED_DOMAIN",
      domain,
    } satisfies ExtensionMessage)) as { ok: boolean; domains?: string[] };
    setExcludedDomains(res.domains ?? []);
    flashNotice(isEn ? `Removed ${domain}.` : `Dominio ${domain} eliminado de la lista.`);
  };

  const matchSection = (keywords: string) =>
    !query.trim() || keywords.toLowerCase().includes(query.trim().toLowerCase());

  const urlChanged = serverUrlDraft.trim().replace(/\/+$/, "") !== settings.serverUrl;

  const navItems: Array<{
    id: OptionsSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: string;
  }> = [
    { id: "security", label: t("ext.sectionSecurity"), icon: Shield },
    { id: "autofill", label: t("ext.sectionAutofill"), icon: Sliders },
    {
      id: "excluded",
      label: isEn ? "Excluded sites" : "Dominios excluidos",
      icon: Ban,
      badge: excludedDomains.length > 0 ? String(excludedDomains.length) : undefined,
    },
    { id: "shortcuts", label: isEn ? "Keyboard shortcuts" : "Atajos de teclado", icon: Keyboard },
    { id: "appearance", label: t("ext.sectionAppearance"), icon: Palette },
  ];

  const scrollToSection = (id: OptionsSectionId) => {
    setActiveNav(id);
    document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-bg text-text">
      {/* Cabecera superior con franja dorada de precision Klaveo */}
      <header className="sticky top-0 z-20 border-b border-border border-t-2 border-t-[#FFD400] bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <KlaveoLogo size={24} showWordmark />
            <span className="h-4 w-px bg-border" aria-hidden="true" />
            <span className="text-[12px] font-medium uppercase tracking-widest text-muted">
              {t("ext.optionsTitle")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LocaleToggle
              locale={locale}
              onChange={(l) => void persist({ ...settings, locale: l })}
            />
            <ThemeToggle
              theme={theme}
              onChange={(th) => void persist({ ...settings, theme: th })}
              locale={locale}
              compact
            />
            <div className="relative w-52">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={1.6}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("ext.searchSetting")}
                className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-3 text-[12.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Layout arquitectonico en 2 columnas */}
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-6 py-7 md:grid-cols-[232px_1fr]">
        {/* Columna izquierda: tarjeta de estado de boveda + navegacion de secciones */}
        <aside className="flex flex-col gap-4 md:sticky md:top-20 md:self-start">
          <div className="klaveo-vault-card rounded-panel p-4 shadow-panel">
            <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-widest text-[#93AB9D]">
              <span>{isEn ? "Vault status" : "Estado bóveda"}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[10px] font-semibold ${
                  vaultStatus?.unlocked
                    ? "bg-[#2E8B62]/25 text-[#7CCBA2] border border-[#2E8B62]/50"
                    : "bg-[#FFD400]/15 text-[#FFD400] border border-[#FFD400]/40"
                }`}
              >
                {vaultStatus?.unlocked ? (
                  <Unlock className="h-2.5 w-2.5" strokeWidth={2} />
                ) : (
                  <Lock className="h-2.5 w-2.5" strokeWidth={2} />
                )}
                {vaultStatus?.unlocked
                  ? isEn
                    ? "Unlocked"
                    : "Activa"
                  : isEn
                    ? "Locked"
                    : "Bloqueada"}
              </span>
            </div>
            <div className="mt-2.5 truncate text-[13px] font-semibold text-white">
              {vaultStatus?.email || (isEn ? "No account yet" : "Sin cuenta activa")}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-[#264236] pt-2.5 text-[11px] text-[#93AB9D]">
              <span className="font-mono">
                {vaultStatus?.itemCount ?? 0} {isEn ? "items" : "elem."}
              </span>
              <span className="font-mono text-[#7CCBA2]">
                {vaultStatus?.connected
                  ? isEn
                    ? "Synced"
                    : "Conectado"
                  : isEn
                    ? "Local"
                    : "Local"}
              </span>
            </div>
          </div>

          <nav aria-label="Secciones de opciones" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`flex items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                    active
                      ? "border-l-2 border-[#FFD400] bg-surface font-semibold text-text shadow-panel"
                      : "border-l-2 border-transparent text-muted hover:bg-surface/60 hover:text-text"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-muted"}`} strokeWidth={1.6} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="rounded-pill bg-raised px-1.5 py-0.5 font-mono text-[10px] text-accent">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => void refreshStatus()}
            className="inline-flex items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-[12px] text-muted hover:border-accent/60 hover:text-text cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} />
            {isEn ? "Refresh status" : "Actualizar estado"}
          </button>
        </aside>

        {/* Columna derecha: paneles de configuracion */}
        <main className="flex flex-col gap-5">
          {savedNotice && <Banner variant="info">{savedNotice}</Banner>}
          {errorNotice && <Banner variant="danger">{errorNotice}</Banner>}

          {matchSection("servidor server url bloqueo lock sesion suspender portapapeles clipboard pin llave key conexion") && (
            <section
              id="sec-security"
              className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4 scroll-mt-20"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-widest text-accent">
                    01 · {isEn ? "Vault Protection" : "Protección de bóveda"}
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-semibold">{t("ext.sectionSecurity")}</h2>
                </div>
                <span className="rounded-pill border border-border bg-bg px-2.5 py-1 font-mono text-[10.5px] text-muted">
                  Argon2id · AES-256-GCM
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[220px]">
                    <Input
                      label={t("ext.serverUrl")}
                      value={serverUrlDraft}
                      error={serverUrlError ?? undefined}
                      onChange={(e) => {
                        setServerUrlDraft(e.target.value);
                        setServerUrlError(null);
                        setConnResult(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSaveServerUrl();
                        }
                      }}
                    />
                  </div>
                  <div className="flex w-full sm:w-auto items-center gap-2">
                    <Button
                      size="compact"
                      variant="secondary"
                      loading={testingConn}
                      onClick={() => void handleTestConnection()}
                      className="flex-1 sm:flex-none"
                    >
                      <Wifi className="h-3.5 w-3.5" strokeWidth={1.6} />
                      {isEn ? "Test" : "Probar"}
                    </Button>
                    <Button
                      size="compact"
                      disabled={!urlChanged}
                      onClick={() => void handleSaveServerUrl()}
                      className="flex-1 sm:flex-none"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                      {isEn ? "Save URL" : "Guardar URL"}
                    </Button>
                  </div>
                </div>
                {connResult && (
                  <div className={`text-[12px] font-medium ${connResult.ok ? "text-accent" : "text-danger"}`}>
                    {connResult.ok
                      ? isEn
                        ? `Connection successful (${connResult.latencyMs ?? 0} ms).`
                        : `Conexión correcta (${connResult.latencyMs ?? 0} ms).`
                      : connResult.error || (isEn ? "Connection failed." : "No se pudo conectar.")}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  label={t("ext.lockTimeout")}
                  value={String(settings.lockTimeoutMinutes)}
                  onChange={(e) =>
                    void persist({
                      ...settings,
                      lockTimeoutMinutes: Number(e.target.value) as ExtensionSettings["lockTimeoutMinutes"],
                    })
                  }
                  options={[
                    { value: "1", label: t("settings.min1") },
                    { value: "5", label: t("settings.min5") },
                    { value: "15", label: t("settings.min15") },
                    { value: "60", label: t("settings.hour1") },
                    { value: "-1", label: isEn ? "On browser close" : "Al cerrar navegador" },
                    { value: "0", label: isEn ? "Never" : "Nunca" },
                  ]}
                />
                <Select
                  label={t("ext.timeoutAction")}
                  value={settings.timeoutAction}
                  onChange={(e) =>
                    void persist({ ...settings, timeoutAction: e.target.value as "lock" | "logout" })
                  }
                  options={[
                    { value: "lock", label: t("vault.lock") },
                    { value: "logout", label: t("auth.signOut") },
                  ]}
                />
                <Select
                  label={t("ext.clipboardClear")}
                  value={String(settings.clipboardClearSeconds)}
                  onChange={(e) =>
                    void persist({
                      ...settings,
                      clipboardClearSeconds: Number(e.target.value) as ExtensionSettings["clipboardClearSeconds"],
                    })
                  }
                  options={[
                    { value: "10", label: "10 s" },
                    { value: "20", label: "20 s" },
                    { value: "30", label: "30 s" },
                    { value: "60", label: "60 s" },
                    { value: "0", label: isEn ? "Never" : "Nunca" },
                  ]}
                />
              </div>

              <Switch
                checked={settings.lockOnSystemSuspend}
                onCheckedChange={(v) => void persist({ ...settings, lockOnSystemSuspend: v })}
                label={t("ext.lockOnSuspend")}
              />

              <div className="flex flex-col gap-3 rounded-card border border-border bg-bg/50 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <Switch
                    checked={Boolean(vaultStatus?.hasPin || showPinForm)}
                    onCheckedChange={(v) => void handleTogglePin(v)}
                    label={t("ext.pinUnlock")}
                    description={
                      isEn
                        ? "Wraps your local vault key with PBKDF2-SHA256 + AES-256-GCM. Auto-wipes after 5 wrong attempts."
                        : "Envuelve tu clave local con PBKDF2-SHA256 + AES-256-GCM. Se borra automáticamente tras 5 intentos fallidos."
                    }
                  />
                  {vaultStatus?.hasPin && !showPinForm && vaultStatus.unlocked && (
                    <Button size="compact" variant="secondary" onClick={() => setShowPinForm(true)}>
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={1.6} />
                      {isEn ? "Change PIN" : "Cambiar PIN"}
                    </Button>
                  )}
                </div>

                {showPinForm && (
                  <form onSubmit={handleSavePin} className="flex flex-col gap-2.5 border-t border-border pt-3">
                    {pinError && <Banner variant="danger">{pinError}</Banner>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <PasswordField
                        label={isEn ? "New PIN (4–32 chars)" : "Nuevo PIN (4–32 caracteres)"}
                        value={pinValue}
                        onChange={(e) => setPinValue(e.target.value)}
                        autoComplete="off"
                        required
                      />
                      <PasswordField
                        label={isEn ? "Confirm PIN" : "Confirmar PIN"}
                        value={pinConfirm}
                        onChange={(e) => setPinConfirm(e.target.value)}
                        autoComplete="off"
                        required
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        size="compact"
                        variant="secondary"
                        onClick={() => {
                          setShowPinForm(false);
                          setPinValue("");
                          setPinConfirm("");
                          setPinError(null);
                        }}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button size="compact" type="submit" loading={pinSaving}>
                        {isEn ? "Save PIN" : "Guardar PIN"}
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              <Switch
                checked={settings.securityKeyUnlockEnabled}
                onCheckedChange={(v) => void persist({ ...settings, securityKeyUnlockEnabled: v })}
                label={t("ext.securityKeyUnlock")}
              />
            </section>
          )}

          {matchSection("autofill relleno uri dominio domain menu guardar save totp iconos icons") && (
            <section
              id="sec-autofill"
              className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4 scroll-mt-20"
            >
              <div className="border-b border-border pb-3">
                <div className="text-[10.5px] font-semibold uppercase tracking-widest text-accent">
                  02 · {isEn ? "Precision Autofill" : "Autorrelleno de precisión"}
                </div>
                <h2 className="mt-0.5 text-[16px] font-semibold">{t("ext.sectionAutofill")}</h2>
              </div>

              <Select
                label={t("ext.defaultUriMatch")}
                value={settings.defaultUriMatch}
                onChange={(e) =>
                  void persist({
                    ...settings,
                    defaultUriMatch: e.target.value as ExtensionSettings["defaultUriMatch"],
                  })
                }
                options={[
                  { value: "domain", label: isEn ? "Base domain (recommended)" : "Dominio base (recomendado)" },
                  { value: "host", label: isEn ? "Exact host" : "Host exacto" },
                  { value: "starts_with", label: isEn ? "Starts with" : "Comienza por" },
                  { value: "exact", label: isEn ? "Exact URL" : "URL exacta" },
                  { value: "regex", label: "Regex" },
                ]}
              />
              <Switch
                checked={settings.autofillOnPageLoad}
                onCheckedChange={(v) => void persist({ ...settings, autofillOnPageLoad: v })}
                label={t("ext.autofillOnLoad")}
                description={t("ext.autofillOnLoadDesc")}
              />
              <Switch
                checked={settings.showInlineFieldMenu}
                onCheckedChange={(v) => void persist({ ...settings, showInlineFieldMenu: v })}
                label={t("ext.inlineMenu")}
              />
              <Switch
                checked={settings.offerSaveAndUpdate}
                onCheckedChange={(v) => void persist({ ...settings, offerSaveAndUpdate: v })}
                label={t("ext.offerSave")}
              />
              <Switch
                checked={settings.copyTotpAfterAutofill}
                onCheckedChange={(v) => void persist({ ...settings, copyTotpAfterAutofill: v })}
                label={t("ext.copyTotpAfter")}
              />
              <Switch
                checked={settings.showSiteIcons}
                onCheckedChange={(v) => void persist({ ...settings, showSiteIcons: v })}
                label={t("ext.showSiteIcons")}
              />
            </section>
          )}

          {matchSection("excluido excluded nunca never domain dominio sitios bloqueados") && (
            <section
              id="sec-excluded"
              className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4 scroll-mt-20"
            >
              <div className="border-b border-border pb-3">
                <div className="text-[10.5px] font-semibold uppercase tracking-widest text-accent">
                  03 · {isEn ? "Never-Save Rules" : "Reglas de exclusión"}
                </div>
                <h2 className="mt-0.5 text-[16px] font-semibold">
                  {isEn ? "Excluded domains (Never prompt to save)" : "Dominios excluidos (Nunca ofrecer guardar)"}
                </h2>
              </div>

              <form onSubmit={handleAddExcludedDomain} className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[220px]">
                  <Input
                    label={isEn ? "Add domain or URL" : "Añadir dominio o URL"}
                    placeholder="intranet.empresa.es"
                    value={newDomainDraft}
                    onChange={(e) => setNewDomainDraft(e.target.value)}
                  />
                </div>
                <Button size="compact" type="submit">
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {isEn ? "Exclude" : "Excluir"}
                </Button>
              </form>

              {excludedDomains.length === 0 ? (
                <div className="rounded-card border border-dashed border-border bg-bg/40 px-4 py-4 text-[12.5px] text-muted">
                  {isEn
                    ? "No excluded domains yet. Click 'Never here' on any save banner or add a domain above."
                    : "Aún no hay dominios excluidos. Pulsa «Nunca aquí» en cualquier aviso de guardado o añade un dominio arriba."}
                </div>
              ) : (
                <div className="divide-y divide-border rounded-card border border-border bg-bg/40 overflow-hidden">
                  {excludedDomains.map((domain) => (
                    <div key={domain} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <span className="inline-flex items-center gap-2 font-mono text-[12.5px] text-text">
                        <Globe className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                        {domain}
                      </span>
                      <button
                        type="button"
                        aria-label={`Eliminar ${domain}`}
                        onClick={() => void handleRemoveExcludedDomain(domain)}
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {matchSection("atajos teclado shortcuts keyboard ctrl shift") && (
            <section
              id="sec-shortcuts"
              className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-3 scroll-mt-20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-widest text-accent">
                    04 · {isEn ? "Power User" : "Productividad"}
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-semibold">
                    {isEn ? "Keyboard shortcuts" : "Atajos de teclado"}
                  </h2>
                </div>
                <span className="rounded-pill border border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-muted">
                  chrome://extensions/shortcuts
                </span>
              </div>
              <div className="divide-y divide-border rounded-card border border-border bg-bg/40 text-[13px]">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>{isEn ? "Open Klaveo popup" : "Abrir bóveda Klaveo"}</span>
                  <kbd className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11.5px] text-accent">
                    Ctrl+Shift+Y
                  </kbd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>
                    {isEn
                      ? "Autofill credentials (repeat to cycle logins)"
                      : "Rellenar credenciales (repite para alternar accesos)"}
                  </span>
                  <kbd className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11.5px] text-accent">
                    Ctrl+Shift+L
                  </kbd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>{isEn ? "Autofill 2FA TOTP code" : "Rellenar código 2FA TOTP"}</span>
                  <kbd className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11.5px] text-accent">
                    Ctrl+Shift+9
                  </kbd>
                </div>
              </div>
            </section>
          )}

          {matchSection("apariencia appearance tema theme idioma language exportar export importar import reset") && (
            <section
              id="sec-appearance"
              className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4 scroll-mt-20"
            >
              <div className="border-b border-border pb-3">
                <div className="text-[10.5px] font-semibold uppercase tracking-widest text-accent">
                  05 · {isEn ? "Preferences & Backup" : "Preferencias y respaldo"}
                </div>
                <h2 className="mt-0.5 text-[16px] font-semibold">{t("ext.sectionAppearance")}</h2>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <ThemeToggle
                  theme={theme}
                  onChange={(th) => void persist({ ...settings, theme: th })}
                  locale={locale}
                />
                <LocaleToggle
                  locale={locale}
                  onChange={(l) => void persist({ ...settings, locale: l })}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="compact"
                    variant="secondary"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(settings, null, 2)], {
                        type: "application/json",
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "klaveo-extension-settings.json";
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download className="h-4 w-4" strokeWidth={1.5} />
                    {t("ext.exportSettings")}
                  </Button>
                  <Button
                    size="compact"
                    variant="secondary"
                    onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = "application/json";
                      input.onchange = async () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        try {
                          const parsed = JSON.parse(await file.text());
                          const migrated = migrateExtensionSettings(parsed);
                          setServerUrlDraft(migrated.serverUrl);
                          await persist(migrated);
                        } catch {
                          flashError(
                            isEn
                              ? "Invalid settings JSON file."
                              : "El archivo JSON de ajustes no es válido.",
                          );
                        }
                      };
                      input.click();
                    }}
                  >
                    <Upload className="h-4 w-4" strokeWidth={1.5} />
                    {t("ext.importSettings")}
                  </Button>
                </div>
                <Button
                  size="compact"
                  variant="secondary"
                  onClick={async () => {
                    const defaults = migrateExtensionSettings({});
                    setServerUrlDraft(defaults.serverUrl);
                    await persist(
                      defaults,
                      isEn ? "Settings restored to defaults." : "Ajustes restablecidos por defecto.",
                    );
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
                  {isEn ? "Reset defaults" : "Restablecer"}
                </Button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>,
);
