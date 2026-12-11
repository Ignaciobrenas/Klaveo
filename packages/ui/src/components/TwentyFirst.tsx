// Componentes modernos inspirados en 21st.dev adaptados al sistema de diseno verde bosque de Klaveo
import React, { useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { cn } from "../utils.js";

// ---------------------------------------------------------------------------
// SpotlightCard: Tarjeta con haz radial interactivo al mover el cursor
// ---------------------------------------------------------------------------
export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  spotlightColor?: string;
}

export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className,
  spotlightColor = "rgba(124, 203, 162, 0.14)",
  ...props
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "relative overflow-hidden rounded-panel border border-border bg-surface shadow-panel transition-colors duration-200 hover:border-accent/50",
        className,
      )}
      {...props}
    >
      {!prefersReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px transition-opacity duration-300"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(380px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// AnimatedTabs: Pestanas con indicador deslizante Framer Motion (layoutId)
// ---------------------------------------------------------------------------
export interface AnimatedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: string | number;
}

export interface AnimatedTabsProps<T extends string = string> {
  tabs: AnimatedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  className?: string;
}

export function AnimatedTabs<T extends string = string>({
  tabs,
  value,
  onChange,
  layoutId = "klaveo-animated-tab",
  className,
}: AnimatedTabsProps<T>): React.ReactElement {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-panel border border-border bg-bg p-1",
        className,
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative inline-flex h-8 items-center gap-1.5 rounded-control px-3 text-[12px] font-medium transition-colors cursor-pointer",
              active ? "text-text" : "text-muted hover:text-text",
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-control border border-border/80 bg-raised shadow-sm"
                aria-hidden="true"
              />
            )}
            {Icon && <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />}
            <span className="relative z-10">{tab.label}</span>
            {tab.badge !== undefined && (
              <span className="relative z-10 rounded-pill bg-surface px-1.5 py-0.5 text-[10px] text-accent border border-border">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OtpInput: Entrada de 6 digitos separados con pegado inteligente y foco fluido
// ---------------------------------------------------------------------------
export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export const OtpInput: React.FC<OtpInputProps> = ({
  value,
  onChange,
  length = 6,
  label,
  disabled = false,
  className,
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? "");

  const updateAt = (idx: number, char: string) => {
    const clean = char.replace(/\D/g, "");
    const nextArr = [...digits];
    nextArr[idx] = clean.slice(-1);
    const joined = nextArr.join("");
    onChange(joined);
    if (clean && idx < length - 1) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      e.preventDefault();
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      e.preventDefault();
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < length - 1) {
      e.preventDefault();
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    const focusIdx = Math.min(pasted.length, length - 1);
    inputsRef.current[focusIdx]?.focus();
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && <span className="text-[12px] font-medium text-muted">{label}</span>}
      <div className="flex items-center justify-between gap-1.5">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? "one-time-code" : "off"}
            maxLength={1}
            disabled={disabled}
            aria-label={`${label ?? "OTP"} ${idx + 1}`}
            value={digit}
            onChange={(e) => updateAt(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            className={cn(
              "h-11 w-full max-w-[44px] rounded-control border bg-surface text-center font-mono text-[16px] font-semibold text-text transition-all",
              digit ? "border-accent bg-raised/70" : "border-border",
              "focus:border-accent focus:outline-none",
            )}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// VaultSecurityBento: Tarjeta interactiva de estado criptografico Zero-Knowledge
// ---------------------------------------------------------------------------
export interface VaultSecurityBentoProps {
  title: string;
  subtitle: string;
  cipherBadge?: string;
  kdfBadge?: string;
  statusLabel: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const VaultSecurityBento: React.FC<VaultSecurityBentoProps> = ({
  title,
  subtitle,
  cipherBadge = "AES-256-GCM + AAD",
  kdfBadge = "Argon2id",
  statusLabel,
  actionLabel,
  onAction,
  className,
}) => {
  return (
    <SpotlightCard className={cn("p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card border border-accent/30 bg-raised text-accent">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.6} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-semibold text-text">{title}</span>
              <span className="inline-flex items-center gap-1 rounded-pill border border-accent/35 bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                {statusLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-muted">{subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-2 py-1 font-mono text-[11px] text-muted">
            <Lock className="h-3 w-3 text-accent" strokeWidth={1.5} />
            {cipherBadge}
          </span>
          <span className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-2 py-1 font-mono text-[11px] text-muted">
            <KeyRound className="h-3 w-3 text-accent" strokeWidth={1.5} />
            {kdfBadge}
          </span>
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="h-8 rounded-control border border-border bg-raised px-3 text-[12px] font-medium text-text transition-colors hover:border-accent/60 hover:text-accent cursor-pointer"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </SpotlightCard>
  );
};
