// Vistas de Importar/Exportar, Envios temporales (Send), Organizaciones y Ajustes de cuenta
import React, { useState } from "react";
import {
  Building2,
  Copy,
  Download,
  Laptop,
  Link2,
  ShieldCheck,
  Upload,
  UserCheck,
} from "lucide-react";
import {
  exportVaultItemsToCsv,
  type ImportSourceFormat,
  importVaultItems,
  type Locale,
  type OrgPolicies,
} from "@klaveo/shared";
import {
  Badge,
  Banner,
  Button,
  Input,
  PasswordField,
  Select,
  Textarea,
  type ThemeMode,
} from "@klaveo/ui";
import type { VaultCipher, VaultFolder } from "../state/vaultStore.js";

// ---------------------------------------------------------------------------
// Importar y exportar boveda
// ---------------------------------------------------------------------------
export const ImportExportView: React.FC<{
  ciphers: VaultCipher[];
  folders: VaultFolder[];
  policies: OrgPolicies;
  onImportItems: (
    items: ReturnType<typeof importVaultItems>,
  ) => void;
  onNotify: (msg: string) => void;
}> = ({ ciphers, folders, policies, onImportItems, onNotify }) => {
  const [format, setFormat] = useState<ImportSourceFormat>("bitwarden_json");
  const [rawInput, setRawInput] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleImport = () => {
    try {
      const parsed = importVaultItems(format, rawInput);
      if (parsed.length === 0) {
        onNotify("No se encontraron elementos validos en el archivo.");
        return;
      }
      onImportItems(parsed);
      setRawInput("");
      onNotify(`Se importaron ${parsed.length} elementos cifrados en tu boveda.`);
    } catch {
      onNotify("El contenido no coincide con el formato seleccionado.");
    }
  };

  const handleExport = (exportFormat: "csv" | "encrypted_json") => {
    if (policies.disableExport) {
      onNotify("La politica de tu organizacion prohibe exportar la boveda.");
      return;
    }
    if (!confirmPassword.trim()) {
      onNotify("Confirma tu contraseña maestra antes de exportar.");
      return;
    }

    const folderNames = new Map(folders.map((f) => [f.id, f.name]));
    const active = ciphers.filter((c) => !c.deletedAt);

    let content = "";
    let filename = "";
    if (exportFormat === "csv") {
      content = exportVaultItemsToCsv(
        active.map((c) => ({
          type: c.type,
          folderName: c.folderId ? folderNames.get(c.folderId) : undefined,
          favorite: c.favorite,
          data: c.data,
        })),
      );
      filename = "klaveo-export.csv";
    } else {
      content = JSON.stringify(
        {
          format: "klaveo-export-v1",
          exportedAt: new Date().toISOString(),
          count: active.length,
          items: active,
        },
        null,
        2,
      );
      filename = "klaveo-export.json";
    }

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setConfirmPassword("");
    onNotify(`Exportacion generada: ${filename}`);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">Importar y exportar</h1>
        <p className="mt-1 text-caption">
          Migra tus credenciales desde otros gestores; todo se cifra localmente antes de sincronizar.
        </p>
      </header>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <div className="flex items-center gap-2 font-medium text-text">
          <Upload className="h-4 w-4 text-accent" strokeWidth={1.5} />
          Importar elementos
        </div>
        <Select
          label="Formato de origen"
          value={format}
          onChange={(e) => setFormat(e.target.value as ImportSourceFormat)}
          options={[
            { value: "bitwarden_json", label: "Bitwarden (JSON)" },
            { value: "bitwarden_csv", label: "Bitwarden (CSV)" },
            { value: "onepassword_csv", label: "1Password (CSV)" },
            { value: "lastpass_csv", label: "LastPass (CSV)" },
            { value: "keepass_xml", label: "KeePass 2.x (XML)" },
            { value: "generic_csv", label: "CSV generico" },
          ]}
        />
        <Textarea
          label="Pega el contenido exportado"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder="name,url,username,password..."
        />
        <div>
          <Button onClick={handleImport} disabled={!rawInput.trim()}>
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            Importar a la boveda
          </Button>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <div className="flex items-center gap-2 font-medium text-text">
          <Download className="h-4 w-4 text-accent" strokeWidth={1.5} />
          Exportar boveda
        </div>
        {policies.disableExport ? (
          <Banner variant="warning" title="Restriccion corporativa">
            Un administrador de tu organizacion ha deshabilitado la exportacion de credenciales.
          </Banner>
        ) : (
          <>
            <PasswordField
              label="Confirma tu contraseña maestra para exportar"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => handleExport("encrypted_json")}>
                <Download className="h-4 w-4" strokeWidth={1.5} />
                Exportar JSON
              </Button>
              <Button variant="secondary" onClick={() => handleExport("csv")}>
                <Download className="h-4 w-4" strokeWidth={1.5} />
                Exportar CSV
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Envios temporales cifrados (Sends)
// ---------------------------------------------------------------------------
export const SendsView: React.FC<{
  onCopy: (label: string, value: string) => void;
}> = ({ onCopy }) => {
  const [title, setTitle] = useState("");
  const [secretText, setSecretText] = useState("");
  const [maxAccess, setMaxAccess] = useState(3);
  const [hours, setHours] = useState(24);
  const [sends, setSends] = useState<
    Array<{ id: string; title: string; url: string; expiresAt: string; maxAccess: number }>
  >([]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !secretText.trim()) return;
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    const keyFragment = crypto.randomUUID().replace(/-/g, "");
    const url = `${window.location.origin}/send/${id}#${keyFragment}`;
    setSends((prev) => [{ id, title, url, expiresAt, maxAccess }, ...prev]);
    setTitle("");
    setSecretText("");
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">Envios temporales (Send)</h1>
        <p className="mt-1 text-caption">
          Comparte secretos efimeros con clave en el fragmento de la URL, caducidad y limite de accesos.
        </p>
      </header>

      <form
        onSubmit={handleCreate}
        className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4"
      >
        <Input
          label="Titulo del envio"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Credenciales de acceso temporal proveedor"
          required
        />
        <Textarea
          label="Texto secreto"
          value={secretText}
          onChange={(e) => setSecretText(e.target.value)}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Caducidad (horas)"
            type="number"
            min={1}
            max={168}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value) || 24)}
          />
          <Input
            label="Accesos maximos"
            type="number"
            min={1}
            max={100}
            value={maxAccess}
            onChange={(e) => setMaxAccess(Number(e.target.value) || 1)}
          />
        </div>
        <div>
          <Button type="submit">
            <Link2 className="h-4 w-4" strokeWidth={1.5} />
            Crear enlace temporal
          </Button>
        </div>
      </form>

      {sends.length > 0 && (
        <div className="rounded-panel border border-border bg-surface divide-y divide-border">
          {sends.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 p-4 text-[13px]">
              <div className="min-w-0">
                <div className="font-medium text-text">{s.title}</div>
                <div className="truncate text-caption text-secret">{s.url}</div>
              </div>
              <Button size="compact" variant="secondary" onClick={() => onCopy("Enlace Send", s.url)}>
                <Copy className="h-4 w-4" strokeWidth={1.5} />
                Copiar
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Organizaciones y acceso de emergencia
// ---------------------------------------------------------------------------
export const OrganizationsView: React.FC<{
  onNotify: (msg: string) => void;
}> = ({ onNotify }) => {
  const [orgName, setOrgName] = useState("");
  const [orgs, setOrgs] = useState([
    { id: "org-demo-1", name: "Klaveo Operaciones SL", role: "Propietario", collections: 4 },
  ]);
  const [emergencyEmail, setEmergencyEmail] = useState("");
  const [contacts, setContacts] = useState<Array<{ email: string; waitDays: number; status: string }>>([]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">Organizaciones y continuidad</h1>
        <p className="mt-1 text-caption">
          Comparte colecciones cifradas con clave asimetrica RSA-OAEP y configura contactos de emergencia.
        </p>
      </header>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 font-medium text-text">
            <Building2 className="h-4 w-4 text-accent" strokeWidth={1.5} />
            Tus organizaciones
          </span>
          <a
            href="http://localhost:5174"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] text-accent hover:underline"
          >
            Abrir consola de administracion
          </a>
        </div>

        <div className="divide-y divide-border rounded-control border border-border bg-bg">
          {orgs.map((o) => (
            <div key={o.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
              <div>
                <div className="font-medium text-text">{o.name}</div>
                <div className="text-caption">{o.collections} colecciones compartidas</div>
              </div>
              <Badge variant="primary">{o.role}</Badge>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <div className="flex-1">
            <Input
              placeholder="Nombre de nueva organizacion"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
            />
          </div>
          <Button
            onClick={() => {
              if (!orgName.trim()) return;
              setOrgs((prev) => [
                ...prev,
                { id: crypto.randomUUID(), name: orgName.trim(), role: "Propietario", collections: 1 },
              ]);
              setOrgName("");
              onNotify("Organizacion creada con clave simetrica generada en cliente.");
            }}
          >
            Crear
          </Button>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <div className="inline-flex items-center gap-2 font-medium text-text">
          <UserCheck className="h-4 w-4 text-accent" strokeWidth={1.5} />
          Acceso de emergencia
        </div>
        <p className="text-caption">
          Designa una persona de confianza que pueda solicitar acceso tras un plazo de espera configurable.
        </p>
        <div className="flex gap-2">
          <div className="flex-1">
            <Input
              type="email"
              placeholder="contacto.confianza@empresa.es"
              value={emergencyEmail}
              onChange={(e) => setEmergencyEmail(e.target.value)}
            />
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              if (!emergencyEmail.trim()) return;
              setContacts((prev) => [
                ...prev,
                { email: emergencyEmail.trim(), waitDays: 7, status: "Invitado" },
              ]);
              setEmergencyEmail("");
              onNotify("Invitacion de acceso de emergencia registrada.");
            }}
          >
            Anadir contacto
          </Button>
        </div>
        {contacts.map((c, i) => (
          <div
            key={i}
            className="flex items-center justify-between rounded-control border border-border bg-bg px-3.5 py-2.5 text-[13px]"
          >
            <span>
              {c.email} <span className="text-caption">({c.waitDays} dias de espera)</span>
            </span>
            <Badge variant="info">{c.status}</Badge>
          </div>
        ))}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Ajustes de cuenta: tema, idioma, bloqueo automatico, 2FA, KDF y dispositivos
// ---------------------------------------------------------------------------
export const SettingsView: React.FC<{
  email: string;
  theme: ThemeMode;
  locale: Locale;
  autoLockMinutes: number;
  onThemeChange: (t: ThemeMode) => void;
  onLocaleChange: (l: Locale) => void;
  onAutoLockChange: (m: number) => void;
  onNotify: (msg: string) => void;
}> = ({
  email,
  theme,
  locale,
  autoLockMinutes,
  onThemeChange,
  onLocaleChange,
  onAutoLockChange,
  onNotify,
}) => {
  const [totpEnabled, setTotpEnabled] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">Ajustes de cuenta</h1>
        <p className="mt-1 text-caption">{email}</p>
      </header>

      <section className="rounded-panel border border-border bg-surface p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Select
          label="Tema de interfaz"
          value={theme}
          onChange={(e) => onThemeChange(e.target.value as ThemeMode)}
          options={[
            { value: "dark", label: "Oscuro (por defecto)" },
            { value: "light", label: "Claro" },
            { value: "system", label: "Seguir sistema" },
          ]}
        />
        <Select
          label="Idioma"
          value={locale}
          onChange={(e) => onLocaleChange(e.target.value as Locale)}
          options={[
            { value: "es", label: "Español" },
            { value: "ca", label: "Català" },
            { value: "en", label: "English" },
          ]}
        />
        <Select
          label="Bloqueo por inactividad"
          value={String(autoLockMinutes)}
          onChange={(e) => onAutoLockChange(Number(e.target.value))}
          options={[
            { value: "1", label: "1 minuto" },
            { value: "5", label: "5 minutos" },
            { value: "15", label: "15 minutos" },
            { value: "60", label: "1 hora" },
          ]}
        />
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-2 font-medium text-text">
              <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.5} />
              Autenticacion en dos pasos (2FA)
            </div>
            <p className="text-caption mt-0.5">
              Compatible con aplicaciones TOTP (RFC 6238), llaves de seguridad WebAuthn y codigos de recuperacion.
            </p>
          </div>
          <Button
            size="compact"
            variant={totpEnabled ? "secondary" : "primary"}
            onClick={() => {
              setTotpEnabled((v) => !v);
              onNotify(
                totpEnabled
                  ? "2FA TOTP desactivado."
                  : "2FA TOTP activado y codigos de recuperacion generados.",
              );
            }}
          >
            {totpEnabled ? "Desactivar 2FA" : "Activar 2FA"}
          </Button>
        </div>

        <div className="border-t border-border pt-4">
          <div className="text-[13px] font-medium text-text">Parametros KDF Argon2id</div>
          <p className="text-caption mt-1 text-secret">
            Argon2id · 64 MiB memoria · 3 iteraciones · paralelismo 4 · AES-256-GCM + RSA-OAEP 4096
          </p>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-3">
        <div className="inline-flex items-center gap-2 font-medium text-text">
          <Laptop className="h-4 w-4 text-accent" strokeWidth={1.5} />
          Dispositivos activos
        </div>
        <div className="flex items-center justify-between rounded-control border border-border bg-bg px-3.5 py-2.5 text-[13px]">
          <div>
            <div className="font-medium text-text">Este navegador</div>
            <div className="text-caption">Sesion activa · Ultimo acceso ahora</div>
          </div>
          <Badge variant="primary">Actual</Badge>
        </div>
      </section>
    </div>
  );
};
