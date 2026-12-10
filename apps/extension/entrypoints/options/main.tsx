// Pagina de opciones de la extension con 18 ajustes, modo oscuro/claro en vivo, bordes redondeados e i18n es/en
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { Download, Search, Upload } from "lucide-react";
import { type ExtensionSettings, migrateExtensionSettings, translate } from "@klaveo/shared";
import {
  Banner,
  Button,
  Input,
  KlaveoLogo,
  LocaleToggle,
  Select,
  Switch,
  ThemeToggle,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import type { ExtensionMessage } from "../../lib/messages";
import "../style.css";

function OptionsApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const [settings, setSettings] = useState<ExtensionSettings>(() => migrateExtensionSettings({}));
  const [query, setQuery] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  useEffect(() => {
    void (async () => {
      const loaded = (await browser.runtime.sendMessage({
        type: "GET_SETTINGS",
      } satisfies ExtensionMessage)) as ExtensionSettings;
      const migrated = migrateExtensionSettings(loaded);
      setSettings(migrated);
      setTheme(migrated.theme);
      setLocale(migrated.locale);
    })();
  }, []);

  const persist = async (next: ExtensionSettings) => {
    setSettings(next);
    setTheme(next.theme);
    setLocale(next.locale);
    await browser.runtime.sendMessage({
      type: "UPDATE_SETTINGS",
      settings: next,
    } satisfies ExtensionMessage);
    setSavedNotice(t("ext.settingsSaved"));
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const matchSection = (keywords: string) =>
    !query.trim() || keywords.toLowerCase().includes(query.trim().toLowerCase());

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

      {matchSection("servidor server url bloqueo lock sesion suspender portapapeles clipboard pin llave key") && (
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">{t("ext.sectionSecurity")}</h2>
          <Input
            label={t("ext.serverUrl")}
            value={settings.serverUrl}
            onChange={(e) => void persist({ ...settings, serverUrl: e.target.value })}
          />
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
                { value: "-1", label: locale === "en" ? "On browser close" : "Al cerrar navegador" },
                { value: "0", label: locale === "en" ? "Never" : "Nunca" },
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
                { value: "0", label: locale === "en" ? "Never" : "Nunca" },
              ]}
            />
          </div>
          <Switch
            checked={settings.lockOnSystemSuspend}
            onCheckedChange={(v) => void persist({ ...settings, lockOnSystemSuspend: v })}
            label={t("ext.lockOnSuspend")}
          />
          <Switch
            checked={settings.pinUnlockEnabled}
            onCheckedChange={(v) => void persist({ ...settings, pinUnlockEnabled: v })}
            label={t("ext.pinUnlock")}
          />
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
              { value: "domain", label: locale === "en" ? "Base domain (recommended)" : "Dominio base (recomendado)" },
              { value: "host", label: locale === "en" ? "Exact host" : "Host exacto" },
              { value: "starts_with", label: locale === "en" ? "Starts with" : "Comienza por" },
              { value: "exact", label: locale === "en" ? "Exact URL" : "URL exacta" },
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

      {matchSection("apariencia appearance tema theme idioma language exportar export importar import") && (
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
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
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
                  const parsed = JSON.parse(await file.text());
                  await persist(migrateExtensionSettings(parsed));
                };
                input.click();
              }}
            >
              <Upload className="h-4 w-4" strokeWidth={1.5} />
              {t("ext.importSettings")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>,
);
