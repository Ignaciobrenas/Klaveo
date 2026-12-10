// Componentes especializados para secretos: PasswordField y SecretText
import React, { useState } from "react";
import { Check, Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { evaluatePasswordStrength } from "@klaveo/crypto";
import { type Locale, translate } from "@klaveo/shared";
import { cn } from "../utils.js";

export interface PasswordFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "onCopy"> {
  label?: string;
  error?: string;
  showStrength?: boolean;
  onGenerate?: () => void;
  onCopy?: (value: string) => void;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({
  label,
  error,
  showStrength = false,
  onGenerate,
  onCopy,
  value,
  className,
  id,
  ...props
}) => {
  const autoId = React.useId();
  const fieldId = id ?? autoId;
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const strValue = typeof value === "string" ? value : "";
  const strength = showStrength ? evaluatePasswordStrength(strValue) : null;

  const strengthColors = [
    "bg-danger",
    "bg-danger",
    "bg-warning",
    "bg-info",
    "bg-primary",
  ];

  const handleCopy = () => {
    if (!strValue) return;
    if (onCopy) {
      onCopy(strValue);
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(strValue);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-[13px] font-medium text-text">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <input
          id={fieldId}
          type={visible ? "text" : "password"}
          value={value}
          spellCheck={false}
          className={cn(
            "h-10 w-full rounded-control bg-bg border border-border pl-3 pr-24 text-[14px] text-text text-secret",
            "placeholder:text-muted placeholder:font-sans transition-colors duration-150",
            "hover:border-accent/60 focus:border-accent",
            error && "border-danger",
            className,
          )}
          {...props}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {onGenerate && (
            <button
              type="button"
              onClick={onGenerate}
              aria-label="Generar contraseña"
              title="Generar contraseña"
              className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            </button>
          )}
          {strValue && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copiar contraseña"
              title="Copiar contraseña"
              className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
            >
              {copied ? (
                <Check className="h-4 w-4 text-accent" strokeWidth={1.5} />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
            title={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            {visible ? (
              <EyeOff className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Eye className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {strength && strValue.length > 0 && (
        <div className="flex flex-col gap-1 pt-0.5" aria-live="polite">
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-4 gap-1">
              {[0, 1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={cn(
                    "h-1.5 rounded-full transition-colors duration-150",
                    step < Math.max(1, strength.score)
                      ? strengthColors[strength.score]
                      : "bg-border",
                  )}
                />
              ))}
            </div>
            <span className="text-[12px] font-medium text-text">{strength.label}</span>
          </div>
          {strength.suggestions[0] && (
            <span className="text-caption">{strength.suggestions[0]}</span>
          )}
        </div>
      )}

      {error && (
        <span role="alert" className="text-[12px] text-danger">
          {error}
        </span>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// SecretText: visualizacion segura con enmascarado por defecto y copia confirmada
// ---------------------------------------------------------------------------
export interface SecretTextProps {
  label?: string;
  value: string;
  maskedByDefault?: boolean;
  allowReveal?: boolean;
  locale?: Locale;
  onCopy?: (value: string) => void;
  className?: string;
}

export const SecretText: React.FC<SecretTextProps> = ({
  label,
  value,
  maskedByDefault = true,
  allowReveal = true,
  locale = "es",
  onCopy,
  className,
}) => {
  const [revealed, setRevealed] = useState(!maskedByDefault);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (onCopy) {
      onCopy(value);
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-control border border-border bg-bg px-3 py-2",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        {label && <div className="text-caption">{label}</div>}
        <div className="truncate text-[14px] text-text text-secret">
          {revealed ? value : "••••••••••••••"}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {allowReveal && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? "Ocultar secreto" : "Mostrar secreto"}
            className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            {revealed ? (
              <EyeOff className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Eye className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copiar secreto"
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[13px] text-muted hover:bg-raised hover:text-text cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-accent" strokeWidth={1.5} />
              <span className="text-accent">{translate(locale, "common.copied")}</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" strokeWidth={1.5} />
              <span>{translate(locale, "common.copy")}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
