// Pantallas de inicio de sesion (con selector 2FA), registro y desbloqueo de boveda
import React, { useState } from "react";
import { KeyRound, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { type Locale, translate } from "@klaveo/shared";
import { Banner, Button, Input, KlaveoLogo, PasswordField } from "@klaveo/ui";

export interface AuthScreensProps {
  mode: "login" | "register" | "unlock";
  locale: Locale;
  lockedEmail?: string;
  loading: boolean;
  error: string | null;
  requires2fa: boolean;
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
  lockedEmail,
  loading,
  error,
  requires2fa,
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
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-[420px] rounded-panel border border-border bg-surface p-7">
        <div className="mb-6 flex items-center justify-between">
          <KlaveoLogo size={26} showWordmark />
          {mode === "unlock" && (
            <span className="inline-flex items-center gap-1.5 text-caption">
              <Lock className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
              Bloqueada
            </span>
          )}
        </div>

        <h1 className="text-title text-text">
          {mode === "register"
            ? translate(locale, "auth.registerTitle")
            : mode === "unlock"
              ? translate(locale, "auth.unlockTitle")
              : translate(locale, "auth.loginTitle")}
        </h1>

        {mode === "unlock" && lockedEmail && (
          <p className="mt-1 text-[13px] text-muted">{lockedEmail}</p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          {mode === "register" && (
            <Input
              label="Nombre completo"
              name="fullname"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ignacio Brenas"
              required
            />
          )}

          {mode !== "unlock" && (
            <Input
              label={translate(locale, "auth.email")}
              type="email"
              name="email"
              autoComplete="username"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@empresa.es"
              required
            />
          )}

          <PasswordField
            label={translate(locale, "auth.masterPassword")}
            name="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showStrength={mode === "register"}
            required
          />

          {mode === "register" && (
            <Banner variant="warning" title="Cifrado zero-knowledge">
              {translate(locale, "auth.masterPasswordWarning")}
            </Banner>
          )}

          {requires2fa && mode === "login" && (
            <div className="flex flex-col gap-3 rounded-control border border-border bg-bg p-3.5">
              <div className="text-[13px] font-medium text-text">
                Verificacion en dos pasos
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "totp", label: "TOTP", icon: Smartphone },
                    { id: "webauthn", label: "Llave", icon: KeyRound },
                    { id: "recovery", label: "Respaldo", icon: ShieldCheck },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTwoFactorMethod(m.id)}
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-control border text-[12px] cursor-pointer ${
                        twoFactorMethod === m.id
                          ? "border-accent bg-raised text-text"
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
                label={translate(locale, "auth.twoFactorCode")}
                inputMode={twoFactorMethod === "totp" ? "numeric" : "text"}
                autoComplete="one-time-code"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder={twoFactorMethod === "totp" ? "123456" : "Codigo de verificacion"}
                required
              />
            </div>
          )}

          {error && <Banner variant="danger">{error}</Banner>}

          <Button type="submit" loading={loading} className="w-full mt-1">
            {mode === "register"
              ? translate(locale, "auth.createAccount")
              : mode === "unlock"
                ? translate(locale, "auth.unlock")
                : translate(locale, "auth.signIn")}
          </Button>
        </form>

        <div className="mt-5 border-t border-border pt-4 text-center text-[13px] text-muted">
          {mode === "unlock" ? (
            <button
              type="button"
              onClick={onSignOut}
              className="text-accent hover:underline cursor-pointer"
            >
              {translate(locale, "auth.signOut")}
            </button>
          ) : mode === "login" ? (
            <span>
              Sin cuenta todavia?{" "}
              <button
                type="button"
                onClick={() => onSwitchMode("register")}
                className="text-accent hover:underline cursor-pointer"
              >
                Crear cuenta
              </button>
            </span>
          ) : (
            <span>
              Ya tienes cuenta?{" "}
              <button
                type="button"
                onClick={() => onSwitchMode("login")}
                className="text-accent hover:underline cursor-pointer"
              >
                Iniciar sesion
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
