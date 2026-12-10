// Pantallas de inicio de sesion (con selector 2FA), registro y desbloqueo de boveda con tema e i18n completo
import React, { useState } from "react";
import { motion } from "framer-motion";
import { KeyRound, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { type Locale, translate } from "@klaveo/shared";
import {
  Banner,
  Button,
  Input,
  KlaveoLogo,
  LocaleToggle,
  PasswordField,
  type ThemeMode,
  ThemeToggle,
} from "@klaveo/ui";
import { SmokeBackground } from "./ui/spooky-smoke-animation.js";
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

  const showGreenSmoke = mode === "login" || mode === "register";
  const isLightTheme =
    theme === "light" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      !window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden klaveo-ambient px-4 py-10">
      {showGreenSmoke && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <SmokeBackground
            smokeColor={isLightTheme ? "#35A473" : "#2E8B62"}
            className={isLightTheme ? "opacity-40" : "opacity-90"}
          />
          <div
            className={
              isLightTheme
                ? "absolute inset-0 bg-gradient-to-b from-bg/55 via-bg/40 to-bg/70"
                : "absolute inset-0 bg-gradient-to-b from-[#08120e]/35 via-transparent to-[#08120e]/65"
            }
          />
        </div>
      )}

      {/* Barra superior discreta con selector de tema e idioma */}
      <div className="relative z-10 mb-5 flex w-full max-w-[432px] items-center justify-between gap-2 rounded-panel border border-border klaveo-glass px-3 py-2 shadow-panel">
        <LocaleToggle locale={locale} onChange={onLocaleChange} />
        <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} compact />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
        className="relative z-10 w-full max-w-[432px] overflow-hidden rounded-panel border border-border klaveo-glass p-7 shadow-elevated"
      >
        {loading && (
          <div className="absolute inset-x-0 top-0">
            <IndeterminateBar
              label={locale === "en" ? "Deriving Argon2id keys" : "Derivando claves Argon2id"}
              className="h-1 w-full rounded-none bg-transparent"
            />
          </div>
        )}
        <div className="mb-6 flex items-center justify-between">
          <KlaveoLogo size={26} showWordmark />
          {mode === "unlock" && (
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-raised px-2.5 py-0.5 text-caption">
              <Lock className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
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
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "totp", label: t("auth.twoFactorTotp"), icon: Smartphone },
                    { id: "webauthn", label: t("auth.twoFactorKey"), icon: KeyRound },
                    { id: "recovery", label: t("auth.twoFactorRecovery"), icon: ShieldCheck },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTwoFactorMethod(m.id)}
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-control border text-[12px] transition-colors cursor-pointer ${
                        twoFactorMethod === m.id
                          ? "border-accent bg-raised text-text font-medium"
                          : "border-border bg-surface text-muted hover:text-text"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <Input
                label={t("auth.twoFactorCode")}
                inputMode={twoFactorMethod === "totp" ? "numeric" : "text"}
                autoComplete="one-time-code"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder={twoFactorMethod === "totp" ? "123456" : t("auth.twoFactorPlaceholder")}
                required
              />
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
    </div>
  );
};
