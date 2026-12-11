// Pantallas de inicio de sesion (con selector 2FA), registro y desbloqueo de boveda con tema e i18n completo
import React, { useState } from "react";
import { motion } from "framer-motion";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { type Locale, translate } from "@klaveo/shared";
import {
  AnimatedPadlock,
  AnimatedTabs,
  AuthSmokeBackdrop,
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
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden klaveo-ambient px-4 py-10">
      <AuthSmokeBackdrop theme={theme} />

      {/* Barra superior discreta con selector de tema e idioma */}
      <div className="relative z-10 mb-5 flex w-full max-w-[432px] items-center justify-between gap-2 rounded-panel border border-border klaveo-glass px-3 py-2 shadow-panel">
        <LocaleToggle locale={locale} onChange={onLocaleChange} />
        <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} compact />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
        className="relative z-10 w-full max-w-[432px] overflow-hidden rounded-panel border border-border klaveo-glass p-7 shadow-elevated before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/60 before:to-transparent"
      >
        {loading && (
          <div className="absolute inset-x-0 top-0">
            <IndeterminateBar
              label={locale === "en" ? "Deriving Argon2id keys" : "Derivando claves Argon2id"}
              className="h-1 w-full rounded-none bg-transparent"
            />
          </div>
        )}
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <VaultSafeDial state={loading ? "unlocking" : "locked"} size={48} />
            <KlaveoLogo size={24} showWordmark />
          </div>
          {mode === "unlock" && (
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-raised px-2.5 py-0.5 text-caption">
              <AnimatedPadlock locked size={14} />
              {t("auth.lockedBadge")}
            </span>
          )}
        </div>

        <h1 className="text-title text-text">
          {mode === "register"
            ? t("auth.registerTitle")
            : mode === "unlock"
              ? t("auth.unlockTitle")
              : t("auth.loginTitle")}
        </h1>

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

        {/* Telemetria criptografica discreta */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono text-muted/85">
          <span className="inline-flex items-center gap-1 rounded-pill border border-border/80 bg-bg/70 px-2 py-0.5">
            <ShieldCheck className="h-3 w-3 text-accent" strokeWidth={1.6} />
            Argon2id 64 MiB
          </span>
          <span className="inline-flex items-center gap-1 rounded-pill border border-border/80 bg-bg/70 px-2 py-0.5">
            AES-256-GCM v2
          </span>
          <span className="inline-flex items-center gap-1 rounded-pill border border-border/80 bg-bg/70 px-2 py-0.5">
            Zero-Knowledge
          </span>
        </div>
      </motion.div>
    </div>
  );
};
