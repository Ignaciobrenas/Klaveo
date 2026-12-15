// Vistas secundarias localizadas (es/en) con bordes redondeados y controles de tema e idioma
import React, { useEffect, useState } from "react";
import {
  Building2,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Link2,
  ShieldCheck,
  Upload,
  UserCheck,
} from "lucide-react";
import {
  base64UrlToBytes,
  buildCipherAad,
  computePublicKeyFingerprint,
  createKdfParams,
  deriveMasterKeys,
  encryptJsonPadded,
  type KdfParams,
} from "@klaveo/crypto";
import {
  exportVaultItemsToCsv,
  type ImportSourceFormat,
  importVaultItems,
  type Locale,
  type OrgPolicies,
  translate,
} from "@klaveo/shared";
import QRCode from "qrcode";
import {
  Badge,
  Banner,
  Button,
  CryptoArchitectureCard,
  Input,
  LocaleToggle,
  OtpInput,
  PasswordField,
  SecretText,
  Select,
  SpotlightCard,
  Switch,
  Textarea,
  type ThemeMode,
  ThemeToggle,
} from "@klaveo/ui";
import type { WebPreferences } from "../state/preferences.js";
import type { VaultCipher, VaultFolder } from "../state/vaultStore.js";

export const ImportExportView: React.FC<{
  locale: Locale;
  ciphers: VaultCipher[];
  folders: VaultFolder[];
  policies: OrgPolicies;
  onImportItems: (items: ReturnType<typeof importVaultItems>) => void;
  onNotify: (msg: string) => void;
}> = ({ locale, ciphers, folders, policies, onImportItems, onNotify }) => {
  const [format, setFormat] = useState<ImportSourceFormat>("bitwarden_json");
  const [rawInput, setRawInput] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const handleImport = () => {
    try {
      const parsed = importVaultItems(format, rawInput);
      if (parsed.length === 0) {
        onNotify(t("ie.emptyImport"));
        return;
      }
      onImportItems(parsed);
      setRawInput("");
      onNotify(t("ie.importedToast", { count: parsed.length }));
    } catch {
      onNotify(t("ie.invalidFormat"));
    }
  };

  const handleExport = async (exportFormat: "csv" | "encrypted_json") => {
    if (policies.disableExport) {
      onNotify(t("ie.exportBlockedDesc"));
      return;
    }
    if (!confirmPassword.trim()) {
      onNotify(t("ie.confirmRequired"));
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
      const kdfParams = createKdfParams();
      const { protectionKey } = await deriveMasterKeys(
        confirmPassword,
        base64UrlToBytes(kdfParams.salt),
        kdfParams,
      );
      const payload = {
        exportedAt: new Date().toISOString(),
        count: active.length,
        folders,
        items: active,
      };
      const encrypted = await encryptJsonPadded(
        protectionKey,
        payload,
        buildCipherAad({ purpose: "vault-export-v2" }),
      );
      content = JSON.stringify(
        {
          format: "klaveo-encrypted-export-v2",
          kdfParams,
          encrypted,
        },
        null,
        2,
      );
      filename = "klaveo-export.encrypted.json";
    }

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setConfirmPassword("");
    onNotify(t("ie.exportedToast", { file: filename }));
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">{t("ie.title")}</h1>
        <p className="mt-1 text-caption">{t("ie.subtitle")}</p>
      </header>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
        <div className="flex items-center gap-2 font-medium text-text">
          <Upload className="h-4 w-4 text-accent" strokeWidth={1.5} />
          {t("ie.importTitle")}
        </div>
        <Select
          label={t("ie.sourceFormat")}
          value={format}
          onChange={(e) => setFormat(e.target.value as ImportSourceFormat)}
          options={[
            { value: "bitwarden_json", label: "Bitwarden (JSON)" },
            { value: "bitwarden_csv", label: "Bitwarden (CSV)" },
            { value: "onepassword_csv", label: "1Password (CSV)" },
            { value: "lastpass_csv", label: "LastPass (CSV)" },
            { value: "keepass_xml", label: "KeePass 2.x (XML)" },
            { value: "generic_csv", label: "CSV" },
          ]}
        />
        <Textarea
          label={t("ie.pasteContent")}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder="name,url,username,password..."
        />
        <div>
          <Button onClick={handleImport} disabled={!rawInput.trim()}>
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            {t("ie.importBtn")}
          </Button>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
        <div className="flex items-center gap-2 font-medium text-text">
          <Download className="h-4 w-4 text-accent" strokeWidth={1.5} />
          {t("ie.exportTitle")}
        </div>
        {policies.disableExport ? (
          <Banner variant="warning" title={t("ie.exportBlockedTitle")}>
            {t("ie.exportBlockedDesc")}
          </Banner>
        ) : (
          <>
            <PasswordField
              label={t("ie.confirmMaster")}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => handleExport("encrypted_json")}>
                <Download className="h-4 w-4" strokeWidth={1.5} />
                {t("ie.exportJson")}
              </Button>
              <Button variant="secondary" onClick={() => handleExport("csv")}>
                <Download className="h-4 w-4" strokeWidth={1.5} />
                {t("ie.exportCsv")}
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export const SendsView: React.FC<{
  locale: Locale;
  onCopy: (label: string, value: string) => void;
  onCreateSend?: (payload: {
    title: string;
    secretText: string;
    hours: number;
    maxAccess: number;
  }) => Promise<{ id: string; title: string; url: string; expiresAt: string; maxAccess: number }>;
}> = ({ locale, onCopy, onCreateSend }) => {
  const [title, setTitle] = useState("");
  const [secretText, setSecretText] = useState("");
  const [maxAccess, setMaxAccess] = useState(3);
  const [hours, setHours] = useState(24);
  const [creating, setCreating] = useState(false);
  const [sends, setSends] = useState<
    Array<{ id: string; title: string; url: string; expiresAt: string; maxAccess: number }>
  >([]);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !secretText.trim()) return;
    setCreating(true);
    try {
      const created = onCreateSend
        ? await onCreateSend({
            title: title.trim(),
            secretText,
            hours,
            maxAccess,
          })
        : {
            id: crypto.randomUUID(),
            title: title.trim(),
            url: `${window.location.origin}/send/${crypto.randomUUID()}#${crypto.randomUUID().replace(/-/g, "")}`,
            expiresAt: new Date(Date.now() + hours * 3600_000).toISOString(),
            maxAccess,
          };
      setSends((prev) => [created, ...prev]);
      setTitle("");
      setSecretText("");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">{t("sends.title")}</h1>
        <p className="mt-1 text-caption">{t("sends.subtitle")}</p>
      </header>

      <form
        onSubmit={handleCreate}
        className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4"
      >
        <Input
          label={t("sends.nameLabel")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("sends.namePlaceholder")}
          required
        />
        <Textarea
          label={t("sends.secretLabel")}
          value={secretText}
          onChange={(e) => setSecretText(e.target.value)}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t("sends.expiryHours")}
            type="number"
            min={1}
            max={168}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value) || 24)}
          />
          <Input
            label={t("sends.maxAccess")}
            type="number"
            min={1}
            max={100}
            value={maxAccess}
            onChange={(e) => setMaxAccess(Number(e.target.value) || 1)}
          />
        </div>
        <div>
          <Button type="submit" loading={creating}>
            <Link2 className="h-4 w-4" strokeWidth={1.5} />
            {t("sends.createBtn")}
          </Button>
        </div>
      </form>

      {sends.length > 0 && (
        <div className="rounded-panel border border-border bg-surface shadow-panel divide-y divide-border">
          {sends.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 p-4 text-[13px]">
              <div className="min-w-0">
                <div className="font-medium text-text">{s.title}</div>
                <div className="truncate text-caption text-secret">{s.url}</div>
              </div>
              <Button size="compact" variant="secondary" onClick={() => onCopy("Send", s.url)}>
                <Copy className="h-4 w-4" strokeWidth={1.5} />
                {t("common.copy")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const OrganizationsView: React.FC<{
  locale: Locale;
  onNotify: (msg: string) => void;
}> = ({ locale, onNotify }) => {
  const [orgName, setOrgName] = useState("");
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string; collections: number }>>([]);
  const [emergencyEmail, setEmergencyEmail] = useState("");
  const [contacts, setContacts] = useState<Array<{ email: string; waitDays: number }>>([]);
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">{t("orgs.title")}</h1>
        <p className="mt-1 text-caption">{t("orgs.subtitle")}</p>
      </header>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 font-medium text-text">
            <Building2 className="h-4 w-4 text-accent" strokeWidth={1.5} />
            {t("orgs.yourOrgs")}
          </span>
          <a
            href="http://localhost:5174"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] text-accent hover:underline"
          >
            {t("orgs.openAdmin")}
          </a>
        </div>

        <div className="divide-y divide-border rounded-card border border-border bg-bg">
          {orgs.map((o) => (
            <div key={o.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
              <div>
                <div className="font-medium text-text">{o.name}</div>
                <div className="text-caption">{t("orgs.sharedCollections", { count: o.collections })}</div>
              </div>
              <Badge variant="primary">{t("admin.roleOwner")}</Badge>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <div className="flex-1">
            <Input
              placeholder={t("orgs.newOrgPlaceholder")}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
            />
          </div>
          <Button
            onClick={() => {
              if (!orgName.trim()) return;
              setOrgs((prev) => [
                ...prev,
                { id: crypto.randomUUID(), name: orgName.trim(), collections: 1 },
              ]);
              setOrgName("");
              onNotify(t("orgs.createdToast"));
            }}
          >
            {t("common.create")}
          </Button>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
        <div className="inline-flex items-center gap-2 font-medium text-text">
          <UserCheck className="h-4 w-4 text-accent" strokeWidth={1.5} />
          {t("orgs.emergencyTitle")}
        </div>
        <p className="text-caption">{t("orgs.emergencyDesc")}</p>
        <div className="flex gap-2">
          <div className="flex-1">
            <Input
              type="email"
              placeholder={t("orgs.emergencyPlaceholder")}
              value={emergencyEmail}
              onChange={(e) => setEmergencyEmail(e.target.value)}
            />
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              if (!emergencyEmail.trim()) return;
              setContacts((prev) => [...prev, { email: emergencyEmail.trim(), waitDays: 7 }]);
              setEmergencyEmail("");
              onNotify(t("orgs.contactAddedToast"));
            }}
          >
            {t("orgs.addContact")}
          </Button>
        </div>
        {contacts.map((c, i) => (
          <div
            key={i}
            className="flex items-center justify-between rounded-card border border-border bg-bg px-3.5 py-2.5 text-[13px]"
          >
            <span>
              {c.email} <span className="text-caption">({t("orgs.waitDays", { days: c.waitDays })})</span>
            </span>
            <Badge variant="info">{t("admin.statusInvited")}</Badge>
          </div>
        ))}
      </section>
    </div>
  );
};

export const SettingsView: React.FC<{
  email: string;
  theme: ThemeMode;
  locale: Locale;
  prefs: WebPreferences;
  twoFactorEnabled: boolean;
  kdfParams?: KdfParams;
  publicKey?: string;
  cacheIntegrityVerified?: boolean;
  onGenerateRecoveryKit?: (
    masterPassword: string,
  ) => Promise<{ recoveryKey: string; recoveryWrappedUserKey: string }>;
  onEnableTotp: () => Promise<{ secret: string; otpauthUri: string }>;
  onVerifyTotp: (code: string) => Promise<{ enabled: boolean; recoveryCodes: string[] }>;
  onDisableTotp: () => Promise<void>;
  onThemeChange: (t: ThemeMode) => void;
  onLocaleChange: (l: Locale) => void;
  onUpdatePrefs: (patch: Partial<WebPreferences>) => void;
  onResetPrefs: () => void;
  onNotify: (msg: string) => void;
}> = ({
  email,
  theme,
  locale,
  prefs,
  twoFactorEnabled,
  kdfParams,
  publicKey,
  cacheIntegrityVerified = false,
  onGenerateRecoveryKit,
  onEnableTotp,
  onVerifyTotp,
  onDisableTotp,
  onThemeChange,
  onLocaleChange,
  onUpdatePrefs,
  onResetPrefs,
  onNotify,
}) => {
  const [totpEnabled, setTotpEnabled] = useState(twoFactorEnabled);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpauthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [busy2fa, setBusy2fa] = useState(false);
  const [fingerprint, setFingerprint] = useState<{ phrase: string; hex: string } | null>(null);
  const [recoveryMasterPw, setRecoveryMasterPw] = useState("");
  const [busyRecovery, setBusyRecovery] = useState(false);
  const [generatedKit, setGeneratedKit] = useState<{
    recoveryKey: string;
    recoveryWrappedUserKey: string;
  } | null>(null);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  useEffect(() => {
    if (!publicKey) {
      setFingerprint(null);
      return;
    }
    let mounted = true;
    void computePublicKeyFingerprint(publicKey, email)
      .then((fp) => {
        if (mounted) setFingerprint({ phrase: fp.phrase, hex: fp.hex });
      })
      .catch(() => {
        if (mounted) setFingerprint(null);
      });
    return () => {
      mounted = false;
    };
  }, [publicKey, email]);

  const handleGenerateRecoveryKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onGenerateRecoveryKit || !recoveryMasterPw.trim()) return;
    setBusyRecovery(true);
    try {
      const kit = await onGenerateRecoveryKit(recoveryMasterPw);
      setGeneratedKit(kit);
      setRecoveryMasterPw("");
      onNotify(
        locale === "en"
          ? "256-bit Zero-Knowledge Recovery Key generated locally."
          : "Clave de recuperación Zero-Knowledge de 256 bits generada localmente.",
      );
    } catch {
      onNotify(
        locale === "en"
          ? "Master password is incorrect."
          : "La contraseña maestra no es correcta.",
      );
    } finally {
      setBusyRecovery(false);
    }
  };

  const downloadRecoveryKit = () => {
    if (!generatedKit) return;
    const text = [
      "KLAVEO ZERO-KNOWLEDGE RECOVERY KIT (256-BIT)",
      "============================================",
      `Account: ${email}`,
      `Generated: ${new Date().toISOString()}`,
      "",
      `Recovery Key: ${generatedKit.recoveryKey}`,
      "",
      `Wrapped User Key (AES-256-GCM + AAD):`,
      generatedKit.recoveryWrappedUserKey,
      "",
      "Store this document offline in a physically secure location.",
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "klaveo-recovery-kit.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const startTotpSetup = async () => {
    setBusy2fa(true);
    try {
      const res = await onEnableTotp();
      const qrDataUrl = await QRCode.toDataURL(res.otpauthUri, {
        width: 220,
        margin: 2,
        color: { dark: "#0F1D17", light: "#FFFFFF" },
      });
      setSetupData({ secret: res.secret, otpauthUri: res.otpauthUri, qrDataUrl });
      setVerifyCode("");
      setRecoveryCodes(null);
    } catch (err) {
      onNotify((err as Error).message || "Error al iniciar la configuracion 2FA.");
    } finally {
      setBusy2fa(false);
    }
  };

  const confirmTotpSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyCode.length < 6) return;
    setBusy2fa(true);
    try {
      const res = await onVerifyTotp(verifyCode);
      setTotpEnabled(res.enabled);
      setRecoveryCodes(res.recoveryCodes);
      setSetupData(null);
      setVerifyCode("");
      onNotify(t("settings.2faEnabledToast"));
    } catch (err) {
      onNotify((err as Error).message || "El codigo TOTP no coincide.");
    } finally {
      setBusy2fa(false);
    }
  };

  const disableTotp = async () => {
    setBusy2fa(true);
    try {
      await onDisableTotp();
      setTotpEnabled(false);
      setSetupData(null);
      setRecoveryCodes(null);
      onNotify(t("settings.2faDisabledToast"));
    } catch (err) {
      onNotify((err as Error).message || "No se pudo desactivar 2FA.");
    } finally {
      setBusy2fa(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-title text-text">{t("settings.title")}</h1>
          <p className="mt-1 text-caption">{email}</p>
        </div>
        <Button size="compact" variant="ghost" onClick={onResetPrefs}>
          {locale === "en" ? "Restore defaults" : "Restablecer ajustes"}
        </Button>
      </header>

      <CryptoArchitectureCard
        locale={locale}
        memoryKiB={kdfParams?.memoryKiB ?? 65536}
        iterations={kdfParams?.iterations ?? 3}
        parallelism={kdfParams?.parallelism ?? 4}
        cacheSealVerified={cacheIntegrityVerified}
        rsaBits={4096}
        fingerprintPhrase={fingerprint?.phrase ?? null}
        fingerprintHex={fingerprint?.hex ?? null}
        onCopyFingerprint={(value) => {
          void navigator.clipboard?.writeText(value);
          onNotify(
            locale === "en"
              ? "Security fingerprint copied."
              : "Huella criptográfica copiada.",
          );
        }}
      />

      {onGenerateRecoveryKit && (
        <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
          <div className="flex items-center gap-2 font-medium text-text">
            <KeyRound className="h-4 w-4 text-accent" strokeWidth={1.6} />
            {locale === "en"
              ? "Zero-Knowledge Recovery Kit (256-bit)"
              : "Kit de Recuperación Zero-Knowledge (256 bits)"}
          </div>
          <p className="text-caption">
            {locale === "en"
              ? "Generate an offline 256-bit CSPRNG recovery key wrapped around your vault key via HKDF-SHA256 + AES-256-GCM."
              : "Genera una clave de recuperación offline de 256 bits CSPRNG que envuelve tu clave de bóveda con HKDF-SHA256 + AES-256-GCM."}
          </p>
          <form onSubmit={handleGenerateRecoveryKit} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <PasswordField
                label={t("ie.confirmMaster")}
                value={recoveryMasterPw}
                onChange={(e) => setRecoveryMasterPw(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={busyRecovery}
              disabled={!recoveryMasterPw.trim()}
            >
              <KeyRound className="h-4 w-4" strokeWidth={1.5} />
              {locale === "en" ? "Generate 256-bit key" : "Generar clave de 256 bits"}
            </Button>
          </form>
          {generatedKit && (
            <div className="flex flex-col gap-3 rounded-card border border-accent/35 bg-bg p-4">
              <SecretText
                label={locale === "en" ? "Recovery Key (KLAV-256)" : "Clave de Recuperación (KLAV-256)"}
                value={generatedKit.recoveryKey}
                maskedByDefault={false}
                locale={locale}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-caption">
                  {locale === "en"
                    ? "Keep this offline. It never leaves your browser."
                    : "Guárdala fuera de línea. Nunca sale de tu navegador."}
                </span>
                <Button size="compact" onClick={downloadRecoveryKit}>
                  <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {locale === "en" ? "Download recovery kit (.txt)" : "Descargar kit (.txt)"}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      <SpotlightCard className="p-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-text">{t("settings.interfaceTheme")}</div>
            <div className="text-caption">{t("common.switchTheme")}</div>
          </div>
          <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
          <div>
            <div className="text-[13px] font-medium text-text">{t("settings.language")}</div>
            <div className="text-caption">{t("common.switchLanguage")}</div>
          </div>
          <LocaleToggle locale={locale} onChange={onLocaleChange} />
        </div>

        <div className="border-t border-border pt-4">
          <Switch
            checked={prefs.compactDensity}
            onCheckedChange={(v) => onUpdatePrefs({ compactDensity: v })}
            label={locale === "en" ? "Compact vault list" : "Lista compacta de la bóveda"}
            description={
              locale === "en"
                ? "Show more credentials per screen with reduced row padding."
                : "Muestra más credenciales por pantalla con filas más densas."
            }
          />
        </div>

        <div className="border-t border-border pt-4">
          <Switch
            checked={prefs.privacyMode}
            onCheckedChange={(v) => onUpdatePrefs({ privacyMode: v })}
            label={locale === "en" ? "Start in Privacy Mode" : "Modo privacidad activado"}
            description={
              locale === "en"
                ? "Blur sensitive usernames and secrets until hovered or copied."
                : "Difumina usuarios y secretos hasta pasar el cursor o copiarlos."
            }
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-4">
          <Select
            label={t("settings.autoLock")}
            value={String(prefs.autoLockMinutes)}
            onChange={(e) => onUpdatePrefs({ autoLockMinutes: Number(e.target.value) })}
            options={[
              { value: "1", label: t("settings.min1") },
              { value: "5", label: t("settings.min5") },
              { value: "15", label: t("settings.min15") },
              { value: "60", label: t("settings.hour1") },
              { value: "0", label: locale === "en" ? "Never" : "Nunca" },
            ]}
          />
          <Select
            label={t("ext.clipboardClear")}
            value={String(prefs.clipboardClearSeconds)}
            onChange={(e) => onUpdatePrefs({ clipboardClearSeconds: Number(e.target.value) })}
            options={[
              { value: "10", label: "10 s" },
              { value: "20", label: "20 s" },
              { value: "30", label: "30 s" },
              { value: "60", label: "60 s" },
              { value: "0", label: locale === "en" ? "Never" : "Nunca" },
            ]}
          />
        </div>
      </SpotlightCard>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 font-medium text-text">
              <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.5} />
              {t("settings.twoFactorTitle")}
            </div>
            <p className="text-caption mt-0.5">{t("settings.twoFactorDesc")}</p>
          </div>
          <Button
            size="compact"
            variant={totpEnabled ? "secondary" : "primary"}
            loading={busy2fa}
            onClick={() => {
              if (totpEnabled) {
                void disableTotp();
              } else {
                void startTotpSetup();
              }
            }}
          >
            {totpEnabled ? t("settings.disable2fa") : t("settings.enable2fa")}
          </Button>
        </div>

        {setupData && (
          <form
            onSubmit={confirmTotpSetup}
            className="flex flex-col gap-4 rounded-card border border-border bg-bg p-4"
          >
            <div className="text-[13px] font-medium text-text">
              {locale === "en"
                ? "Scan this QR code with Microsoft Authenticator or any TOTP app"
                : locale === "ca"
                  ? "Escaneja aquest codi QR amb Microsoft Authenticator o qualsevol app TOTP"
                  : "Escanea este código QR con Microsoft Authenticator o cualquier app TOTP"}
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <img
                src={setupData.qrDataUrl}
                alt="QR 2FA TOTP"
                className="h-44 w-44 rounded-card border border-border bg-white p-2"
              />
              <div className="flex flex-1 min-w-[220px] flex-col gap-3">
                <SecretText
                  label={locale === "en" ? "Manual Base32 key" : "Clave manual Base32"}
                  value={setupData.secret}
                />
                <OtpInput
                  label={
                    locale === "en"
                      ? "Enter the 6-digit code from Microsoft Authenticator"
                      : "Introduce el código de 6 dígitos de Microsoft Authenticator"
                  }
                  value={verifyCode}
                  onChange={setVerifyCode}
                />
                <div className="flex items-center gap-2">
                  <Button type="submit" size="compact" loading={busy2fa} disabled={verifyCode.length < 6}>
                    {locale === "en" ? "Verify and enable" : "Verificar y activar"}
                  </Button>
                  <Button
                    type="button"
                    size="compact"
                    variant="ghost"
                    onClick={() => setSetupData(null)}
                  >
                    {t("common.cancel")}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        )}

        {recoveryCodes && (
          <Banner
            variant="warning"
            title={locale === "en" ? "Save your recovery codes" : "Guarda tus códigos de recuperación"}
          >
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[12px]">
              {recoveryCodes.map((code) => (
                <code key={code} className="rounded border border-border bg-surface px-2 py-1 text-center">
                  {code}
                </code>
              ))}
            </div>
          </Banner>
        )}

        <div className="border-t border-border pt-4">
          <div className="text-[13px] font-medium text-text">{t("settings.kdfTitle")}</div>
          <p className="text-caption mt-1 text-secret">
            Argon2id · 64 MiB · 3 iter · p=4 · AES-256-GCM + RSA-OAEP 4096
          </p>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-3">
        <div className="inline-flex items-center gap-2 font-medium text-text">
          <Laptop className="h-4 w-4 text-accent" strokeWidth={1.5} />
          {t("settings.devicesTitle")}
        </div>
        <div className="flex items-center justify-between rounded-card border border-border bg-bg px-3.5 py-2.5 text-[13px]">
          <div>
            <div className="font-medium text-text">{t("settings.thisBrowser")}</div>
            <div className="text-caption">{t("settings.activeSessionNow")}</div>
          </div>
          <Badge variant="primary">{t("settings.currentDevice")}</Badge>
        </div>
      </section>
    </div>
  );
};
