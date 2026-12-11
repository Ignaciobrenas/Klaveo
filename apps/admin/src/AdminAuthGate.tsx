// Pantalla de acceso a la consola de administracion con fondo WebGL2 verde y autenticacion real Argon2id
import React, { useState } from "react";
import { motion } from "framer-motion";
import { Shield } from "lucide-react";
import { base64UrlToBytes, deriveMasterKeys } from "@klaveo/crypto";
import { KlaveoClient } from "@klaveo/sdk";
import { type Locale, translate } from "@klaveo/shared";
import {
  AuthSmokeBackdrop,
  Badge,
  Banner,
  Button,
  Input,
  KlaveoLogo,
  LocaleToggle,
  PasswordField,
  ThemeToggle,
  VaultSafeDial,
} from "@klaveo/ui";

export interface AdminSessionInfo {
  email: string;
  orgName: string;
  orgId: string | null;
  connected: boolean;
  client: KlaveoClient | null;
}

export interface AdminAuthGateProps {
  locale: Locale;
  theme: "dark" | "light" | "system";
  onLocaleChange: (locale: Locale) => void;
  onThemeChange: (theme: "dark" | "light" | "system") => void;
  onAuthenticated: (session: AdminSessionInfo) => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  locale,
  theme,
  onLocaleChange,
  onThemeChange,
  onAuthenticated,
}) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgNameInput, setOrgNameInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const isEn = locale === "en";

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const client = new KlaveoClient({ baseUrl: "/api" });
      const pre = await client.prelogin(email.trim());
      const { authHash } = await deriveMasterKeys(
        password,
        base64UrlToBytes(pre.kdfParams.salt),
        pre.kdfParams,
      );
      const res = await client.login({
        email: email.trim(),
        authHash,
        deviceName: "Klaveo Admin Console",
        deviceType: "web",
      });
      const synced = await client.sync();
      const firstOrg = synced.organizations[0];
      onAuthenticated({
        email: res.user.email,
        orgName: firstOrg?.name || orgNameInput.trim() || "Klaveo Admin",
        orgId: firstOrg?.id ?? null,
        connected: true,
        client,
      });
    } catch (err) {
      setError(
        (err as Error).message ||
          (isEn
            ? "Could not authenticate against the Klaveo API."
            : "No se pudo autenticar contra la API de Klaveo."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden klaveo-ambient px-4 py-10">
      <AuthSmokeBackdrop theme={theme} />

      <div className="relative z-10 mb-5 flex w-full max-w-[432px] items-center justify-between gap-2 rounded-panel border border-border klaveo-glass px-3 py-2 shadow-panel">
        <LocaleToggle locale={locale} onChange={onLocaleChange} />
        <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} compact />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
        className="relative z-10 w-full max-w-[432px] rounded-panel border border-border klaveo-glass p-7 shadow-elevated"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <VaultSafeDial state={loading ? "unlocking" : "locked"} size={44} />
            <KlaveoLogo size={22} showWordmark />
          </div>
          <Badge variant="primary">
            <Shield className="mr-1 inline h-3 w-3" strokeWidth={1.5} />
            {t("admin.badge")}
          </Badge>
        </div>

        <h1 className="text-title text-text">
          {isEn ? "Admin Console Sign In" : "Acceso a Consola de Administración"}
        </h1>
        <p className="mt-1 text-caption">
          {isEn
            ? "Sign in with your Klaveo administrator account to manage live organizations."
            : "Inicia sesión con tu cuenta de Klaveo para administrar organizaciones reales."}
        </p>

        {error && (
          <div className="mt-4">
            <Banner variant="danger">{error}</Banner>
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-5 flex flex-col gap-4">
          <Input
            label={t("auth.email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@dominio.com"
            required
          />
          <PasswordField
            label={t("auth.masterPassword")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          <Input
            label={isEn ? "Organization name (optional)" : "Nombre de organización (opcional)"}
            value={orgNameInput}
            onChange={(e) => setOrgNameInput(e.target.value)}
            placeholder="Mi Organización"
          />
          <Button type="submit" loading={loading} className="w-full mt-1">
            {t("auth.signIn")}
          </Button>
        </form>

        <div className="mt-5 border-t border-border pt-4 text-center">
          <button
            type="button"
            onClick={() =>
              onAuthenticated({
                email: email.trim() || "local",
                orgName: orgNameInput.trim() || "Klaveo Admin",
                orgId: null,
                connected: false,
                client: null,
              })
            }
            className="text-[12px] text-muted hover:text-accent cursor-pointer"
          >
            {isEn ? "Continue in local workspace" : "Continuar en espacio local sin servidor"}
          </button>
        </div>
      </motion.div>
    </div>
  );
};
