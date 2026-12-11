// Pantallas de inicio de sesion (con selector 2FA), registro y desbloqueo de boveda con tema e i18n completo
import React, { useState } from "react";
import { motion } from "framer-motion";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { type Locale, translate } from "@klaveo/shared";
import {
  AnimatedPadlock,
  AnimatedTabs,
  Banner,
  Button,
  Input,
  KlaveoLogo,
  LocaleToggle,
  OtpInput,
  PasswordField,
  type ThemeMode,
  ThemeToggle,
  VaultSafeDial,
} from "@klaveo/ui";
import { IndeterminateBar, PulseDots } from "./ui/xevrion-loader-set.js";

export interface AuthScreensProps {
  mode: "login" | "register" | "unlock";
  locale: Locale;
  theme: ThemeMode;
  lockedEmail?: string;
  loading: boolean;
  error: string | null;
  requires2fa: boolean;
  onLocaleChange: (locale: Locale) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onSwitchMode: (mode: "login" | "register") => void;
  onLogin: (payload: {
    email: string;
    password: string;
    twoFactorMethod?: "totp" | "webauthn" | "recovery";
    twoFactorCode?: string;
  }) => Promise<void>;
  onRegister: (payload: { email: string; name: string; password: string }) => Promise<void>;
  onSignOut: () => void;
}

export const AuthScreens: React.FC<AuthScreensProps> = ({
  mode,
  locale,
  theme,
  lockedEmail,
  loading,
  error,
  requires2fa,
  onLocaleChange,
  onThemeChange,
  onSwitchMode,
  onLogin,
  onRegister,
  onSignOut,
}) => {
  const [email, setEmail] = useState(lockedEmail ?? "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [twoFactorMethod, setTwoFactorMethod] = useState<"totp" | "webauthn" | "recovery">("totp");
  const [twoFactorCode, setTwoFactorCode] = useState("");

  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "register") {
      await onRegister({ email, name: name || email.split("@")[0]!, password });
    } else {
      await onLogin({
        email: mode === "unlock" ? (lockedEmail ?? email) : email,
        password,
        twoFactorMethod: requires2fa ? twoFactorMethod : undefined,
        twoFactorCode: requires2fa ? twoFactorCode : undefined,
      });
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      {/* Barra superior minima estilo Bitwarden */}
      <header className="flex items-center justify-end gap-2 px-6 py-4">
        <LocaleToggle locale={locale} onChange={onLocaleChange} />
        <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} compact />
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-12">
        {/* Marca centrada sobre la tarjeta (estructura exacta de Bitwarden Web Vault) */}
        <div className="mb-6 flex flex-col items-center gap-2">
          <KlaveoLogo size={32} showWordmark />
          {mode === "unlock" && (
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface px-2.5 py-0.5 text-caption">
              <AnimatedPadlock locked size={13} />
              {t("auth.lockedBadge")}
            </span>
          )}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="relative w-full max-w-[400px] overflow-hidden rounded-panel border border-border bg-surface p-6 shadow-panel"
        >
          {loading && (
            <div className="absolute inset-x-0 top-0">
              <IndeterminateBar
                label={locale === "en" ? "Deriving Argon2id keys" : "Derivando claves Argon2id"}
                className="h-1 w-full rounded-none bg-transparent"
              />
            </div>
          )}

          <div className="mb-1 flex items-center justify-between gap-3">
            <h1 className="text-[20px] font-semibold tracking-tight text-text">
              {mode === "register"
                ? t("auth.registerTitle")
                : mode === "unlock"
                  ? t("auth.unlockTitle")
                  : t("auth.loginTitle")}
            </h1>
            <VaultSafeDial state={loading ? "unlocking" : "locked"} size={48} />
          </div>

        {mode === "unlock" && lockedEmail && (
          <p className="mt-1 text-[13px] text-muted">{lockedEmail}</p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          {mode === "register" && (
            <Input
              label={t("auth.fullName")}
              name="fullname"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("auth.fullNamePlaceholder")}
              required
            />
          )}

          {mode !== "unlock" && (
            <Input
              label={t("auth.email")}
              type="email"
              name="email"
              autoComplete="username"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPlaceholder")}
              required
            />
          )}

          <PasswordField
            label={t("auth.masterPassword")}
            name="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showStrength={mode === "register"}
            required
          />

          {mode === "register" && (
            <Banner variant="warning" title={t("auth.zeroKnowledgeTitle")}>
              {t("auth.masterPasswordWarning")}
            </Banner>
          )}

          {requires2fa && mode === "login" && (
            <div className="flex flex-col gap-3 rounded-card border border-border bg-bg p-3.5">
              <div className="text-[13px] font-medium text-text">
                {t("auth.twoFactorTitle")}
              </div>
              <AnimatedTabs
                layoutId="auth-2fa-method"
                value={twoFactorMethod}
                onChange={setTwoFactorMethod}
                tabs={[
                  { id: "totp", label: t("auth.twoFactorTotp"), icon: Smartphone },
                  { id: "webauthn", label: t("auth.twoFactorKey"), icon: KeyRound },
                  { id: "recovery", label: t("auth.twoFactorRecovery"), icon: ShieldCheck },
                ]}
              />
              {twoFactorMethod === "totp" ? (
                <OtpInput
                  label={t("auth.twoFactorCode")}
                  value={twoFactorCode}
                  onChange={setTwoFactorCode}
                />
              ) : (
                <Input
                  label={t("auth.twoFactorCode")}
                  inputMode="text"
                  autoComplete="one-time-code"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  placeholder={t("auth.twoFactorPlaceholder")}
                  required
                />
              )}
            </div>
          )}

          {error && <Banner variant="danger">{error}</Banner>}

          <Button type="submit" loading={loading} className="w-full mt-1">
            {mode === "register"
              ? t("auth.createAccount")
              : mode === "unlock"
                ? t("auth.unlock")
                : t("auth.signIn")}
          </Button>

          {loading && (
            <div className="flex items-center justify-center gap-3 pt-1 text-caption text-muted">
              <PulseDots
                label={locale === "en" ? "Deriving encryption keys" : "Derivando claves cifradas"}
              />
              <span>
                {locale === "en"
                  ? "Deriving Argon2id keys locally..."
                  : "Derivando claves Argon2id localmente..."}
              </span>
            </div>
          )}
        </form>

        <div className="mt-5 border-t border-border pt-4 text-center text-[13px] text-muted">
          {mode === "unlock" ? (
            <button
              type="button"
              onClick={onSignOut}
              className="text-accent hover:underline cursor-pointer"
            >
              {t("auth.signOut")}
            </button>
          ) : mode === "login" ? (
            <span>
              {t("auth.noAccountYet")}{" "}
              <button
                type="button"
                onClick={() => onSwitchMode("register")}
                className="text-accent hover:underline cursor-pointer"
              >
                {t("auth.createAccount")}
              </button>
            </span>
          ) : (
            <span>
              {t("auth.haveAccount")}{" "}
              <button
                type="button"
                onClick={() => onSwitchMode("login")}
                className="text-accent hover:underline cursor-pointer"
              >
                {t("auth.signIn")}
              </button>
            </span>
          )}
        </div>

        </motion.div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted">
          <span>Argon2id · 64 MiB</span>
          <span>·</span>
          <span>AES-256-GCM v2</span>
          <span>·</span>
          <span>Zero-Knowledge</span>
        </div>
      </main>
    </div>
  );
};
