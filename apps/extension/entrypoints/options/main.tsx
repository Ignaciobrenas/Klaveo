// Pagina de opciones de la extension con las 18 configuraciones tipadas, buscador e import/export
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { Download, Search, Upload } from "lucide-react";
import { type ExtensionSettings, migrateExtensionSettings } from "@klaveo/shared";
import { Banner, Button, Input, KlaveoLogo, Select, Switch } from "@klaveo/ui";
import type { ExtensionMessage } from "../../lib/messages";
import "../style.css";

function OptionsApp() {
  const [settings, setSettings] = useState<ExtensionSettings>(() => migrateExtensionSettings({}));
  const [query, setQuery] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const loaded = (await browser.runtime.sendMessage({
        type: "GET_SETTINGS",
      } satisfies ExtensionMessage)) as ExtensionSettings;
      setSettings(migrateExtensionSettings(loaded));
    })();
  }, []);

  const persist = async (next: ExtensionSettings) => {
    setSettings(next);
    await browser.runtime.sendMessage({
      type: "UPDATE_SETTINGS",
      settings: next,
    } satisfies ExtensionMessage);
    setSavedNotice("Ajustes guardados.");
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const matchSection = (keywords: string) =>
    !query.trim() || keywords.toLowerCase().includes(query.trim().toLowerCase());

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <KlaveoLogo size={26} showWordmark />
          <span className="text-caption">Opciones de la extension</span>
        </div>
        <div className="relative w-64">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ajuste..."
            className="h-8 w-full rounded-control border border-border bg-surface pl-8 pr-3 text-[13px] text-text placeholder:text-muted"
          />
        </div>
      </header>

      {savedNotice && <Banner variant="info">{savedNotice}</Banner>}

      {matchSection("servidor url bloqueo sesion suspender portapapeles pin llave seguridad") && (
        <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">Conexion y seguridad</h2>
          <Input
            label="URL del servidor (HTTPS)"
            value={settings.serverUrl}
            onChange={(e) => void persist({ ...settings, serverUrl: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Tiempo de bloqueo"
              value={String(settings.lockTimeoutMinutes)}
              onChange={(e) =>
                void persist({
                  ...settings,
                  lockTimeoutMinutes: Number(e.target.value) as ExtensionSettings["lockTimeoutMinutes"],
                })
              }
              options={[
                { value: "1", label: "1 minuto" },
                { value: "5", label: "5 minutos" },
                { value: "15", label: "15 minutos" },
                { value: "60", label: "1 hora" },
                { value: "-1", label: "Al cerrar navegador" },
                { value: "0", label: "Nunca" },
              ]}
            />
            <Select
              label="Accion al agotar tiempo"
              value={settings.timeoutAction}
              onChange={(e) =>
                void persist({ ...settings, timeoutAction: e.target.value as "lock" | "logout" })
              }
              options={[
                { value: "lock", label: "Bloquear" },
                { value: "logout", label: "Cerrar sesion" },
              ]}
            />
            <Select
              label="Borrado del portapapeles"
              value={String(settings.clipboardClearSeconds)}
              onChange={(e) =>
                void persist({
                  ...settings,
                  clipboardClearSeconds: Number(e.target.value) as ExtensionSettings["clipboardClearSeconds"],
                })
              }
              options={[
                { value: "10", label: "10 segundos" },
                { value: "20", label: "20 segundos" },
                { value: "30", label: "30 segundos" },
                { value: "60", label: "1 minuto" },
                { value: "0", label: "Nunca" },
              ]}
            />
          </div>
          <Switch
            checked={settings.lockOnSystemSuspend}
            onCheckedChange={(v) => void persist({ ...settings, lockOnSystemSuspend: v })}
            label="Bloquear al suspender el equipo"
          />
          <Switch
            checked={settings.pinUnlockEnabled}
            onCheckedChange={(v) => void persist({ ...settings, pinUnlockEnabled: v })}
            label="Desbloqueo rapido con PIN"
          />
          <Switch
            checked={settings.securityKeyUnlockEnabled}
            onCheckedChange={(v) => void persist({ ...settings, securityKeyUnlockEnabled: v })}
            label="Desbloqueo con llave de seguridad WebAuthn"
          />
        </section>
      )}

      {matchSection("autofill relleno uri dominio menu guardar totp iconos") && (
        <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">Autorrelleno</h2>
          <Select
            label="Coincidencia de URI por defecto"
            value={settings.defaultUriMatch}
            onChange={(e) =>
              void persist({
                ...settings,
                defaultUriMatch: e.target.value as ExtensionSettings["defaultUriMatch"],
              })
            }
            options={[
              { value: "domain", label: "Dominio base (recomendado)" },
              { value: "host", label: "Host exacto" },
              { value: "starts_with", label: "Comienza por" },
              { value: "exact", label: "URL exacta" },
              { value: "regex", label: "Expresion regular" },
            ]}
          />
          <Switch
            checked={settings.autofillOnPageLoad}
            onCheckedChange={(v) => void persist({ ...settings, autofillOnPageLoad: v })}
            label="Relleno automatico al cargar la pagina"
            description="Desactivado por defecto para proteger frente a formularios ocultos."
          />
          <Switch
            checked={settings.showInlineFieldMenu}
            onCheckedChange={(v) => void persist({ ...settings, showInlineFieldMenu: v })}
            label="Menu en linea sobre campos de acceso"
          />
          <Switch
            checked={settings.offerSaveAndUpdate}
            onCheckedChange={(v) => void persist({ ...settings, offerSaveAndUpdate: v })}
            label="Ofrecer guardar y actualizar credenciales"
          />
          <Switch
            checked={settings.copyTotpAfterAutofill}
            onCheckedChange={(v) => void persist({ ...settings, copyTotpAfterAutofill: v })}
            label="Copiar codigo TOTP automaticamente tras rellenar"
          />
          <Switch
            checked={settings.showSiteIcons}
            onCheckedChange={(v) => void persist({ ...settings, showSiteIcons: v })}
            label="Mostrar iconos de sitios"
          />
        </section>
      )}

      {matchSection("apariencia tema idioma exportar importar") && (
        <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold">Apariencia y copia de ajustes</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Tema"
              value={settings.theme}
              onChange={(e) =>
                void persist({ ...settings, theme: e.target.value as ExtensionSettings["theme"] })
              }
              options={[
                { value: "dark", label: "Oscuro" },
                { value: "light", label: "Claro" },
                { value: "system", label: "Sistema" },
              ]}
            />
            <Select
              label="Idioma"
              value={settings.locale}
              onChange={(e) =>
                void persist({ ...settings, locale: e.target.value as ExtensionSettings["locale"] })
              }
              options={[
                { value: "es", label: "Español" },
                { value: "ca", label: "Català" },
                { value: "en", label: "English" },
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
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
              Exportar ajustes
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
              Importar ajustes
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
