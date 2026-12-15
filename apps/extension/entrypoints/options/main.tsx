// Pagina de opciones de la extension con validacion segura de URL, test de conexion, PIN cifrado, atajos e import/export
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Check,
  Download,
  KeyRound,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Search,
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
      const st = (await browser.runtime.sendMessage({
        type: "GET_STATUS",
      } satisfies ExtensionMessage)) as ExtensionStatusResponse;
      setVaultStatus(st);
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

  const matchSection = (keywords: string) =>
    !query.trim() || keywords.toLowerCase().includes(query.trim().toLowerCase());

  const urlChanged = serverUrlDraft.trim().replace(/\/+$/, "") !== settings.serverUrl;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <KlaveoLogo size={26} showWordmark />
          <span className="text-caption">{t("ext.optionsTitle")}</span>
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
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("ext.searchSetting")}
              className="h-8 w-full rounded-control border border-border bg-surface pl-8 pr-3 text-[13px] text-text placeholder:text-muted"
            />
          </div>
        </div>
      </header>

      {savedNotice && <Banner variant="info">{savedNotice}</Banner>}
      {errorNotice && <Banner variant="danger">{errorNotice}</Banner>}

      {matchSection("servidor server url bloqueo lock sesion suspender portapapeles clipboard pin llave key conexion") && (
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">{t("ext.sectionSecurity")}</h2>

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
              <Button
                size="compact"
                variant="secondary"
                loading={testingConn}
                onClick={() => void handleTestConnection()}
              >
                <Wifi className="h-3.5 w-3.5" strokeWidth={1.6} />
                {isEn ? "Test" : "Probar"}
              </Button>
              <Button
                size="compact"
                disabled={!urlChanged}
                onClick={() => void handleSaveServerUrl()}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                {isEn ? "Save URL" : "Guardar URL"}
              </Button>
            </div>
            {connResult && (
              <div
                className={`text-[12px] ${
                  connResult.ok ? "text-accent" : "text-danger"
                }`}
              >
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

          <div className="flex flex-col gap-3 rounded-card border border-border bg-bg/40 p-3.5">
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
                <Button
                  size="compact"
                  variant="secondary"
                  onClick={() => setShowPinForm(true)}
                >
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
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">{t("ext.sectionAutofill")}</h2>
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

      {matchSection("atajos teclado shortcuts keyboard ctrl shift") && (
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Keyboard className="h-4 w-4 text-accent" strokeWidth={1.6} />
              {isEn ? "Keyboard shortcuts" : "Atajos de teclado"}
            </h2>
            <span className="text-caption font-mono">chrome://extensions/shortcuts</span>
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
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">{t("ext.sectionAppearance")}</h2>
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

      <footer className="flex items-center justify-between text-caption pt-2">
        <span>Klaveo Extension · Manifest V3 · Argon2id + AES-256-GCM</span>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" strokeWidth={1.6} />
          {isEn ? "Refresh status" : "Actualizar estado"}
        </button>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>,
);
