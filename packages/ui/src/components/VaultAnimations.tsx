// Animaciones vectoriales de caja fuerte, candado mecanico y avatares estilo Bitwarden para Klaveo
import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CreditCard, FileText, KeyRound, User } from "lucide-react";
import { cn } from "../utils.js";

// ---------------------------------------------------------------------------
// VaultSafeDial: Caja fuerte mecanica animada con dial giratorio y pernos
// ---------------------------------------------------------------------------
export interface VaultSafeDialProps {
  state?: "locked" | "unlocking" | "unlocked";
  size?: number;
  className?: string;
}

export const VaultSafeDial: React.FC<VaultSafeDialProps> = ({
  state = "locked",
  size = 64,
  className,
}) => {
  const prefersReduced = useReducedMotion();
  const isUnlocking = state === "unlocking";
  const isUnlocked = state === "unlocked";

  return (
    <div
      className={cn("relative inline-flex items-center justify-center shrink-0", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Halo ambiental sutil */}
      <motion.div
        className="absolute inset-0 rounded-full"
        animate={{
          boxShadow: isUnlocking
            ? "0 0 28px rgba(124, 203, 162, 0.42)"
            : isUnlocked
              ? "0 0 22px rgba(46, 139, 98, 0.35)"
              : "0 0 14px rgba(46, 139, 98, 0.16)",
        }}
        transition={{ duration: 0.4 }}
      />

      <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        {/* Marco exterior de la caja fuerte */}
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="14"
          fill="var(--surface)"
          stroke="var(--border)"
          strokeWidth="2"
        />
        <rect
          x="7"
          y="7"
          width="50"
          height="50"
          rx="10"
          fill="var(--bg)"
          stroke="var(--primary)"
          strokeOpacity="0.45"
          strokeWidth="1.25"
        />

        {/* Pernos de cierre laterales (se retraen al desbloquear) */}
        <motion.rect
          y="20"
          width="5"
          height="6"
          rx="1.5"
          fill="var(--accent)"
          animate={{ x: isUnlocked ? 4 : 8, opacity: isUnlocked ? 0.5 : 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 22 }}
        />
        <motion.rect
          y="38"
          width="5"
          height="6"
          rx="1.5"
          fill="var(--accent)"
          animate={{ x: isUnlocked ? 4 : 8, opacity: isUnlocked ? 0.5 : 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 22 }}
        />

        {/* Dial giratorio con muescas de precision */}
        <motion.g
          style={{ originX: "32px", originY: "32px" }}
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { rotate: 360 }
                : isUnlocked
                  ? { rotate: 90 }
                  : { rotate: 0 }
          }
          transition={
            isUnlocking
              ? { repeat: Infinity, duration: 1.8, ease: "linear" }
              : { type: "spring", stiffness: 220, damping: 20 }
          }
        >
          <circle
            cx="32"
            cy="32"
            r="16"
            fill="var(--raised)"
            stroke="var(--accent)"
            strokeWidth="1.75"
          />
          <circle
            cx="32"
            cy="32"
            r="11.5"
            stroke="var(--border)"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <line x1="32" y1="16" x2="32" y2="21" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
          <line x1="32" y1="43" x2="32" y2="48" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="16" y1="32" x2="21" y2="32" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="43" y1="32" x2="48" y2="32" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" />
        </motion.g>

        {/* Nucleo central */}
        <motion.circle
          cx="32"
          cy="32"
          r="5"
          fill={isUnlocked ? "var(--accent)" : "var(--primary)"}
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { scale: [1, 1.18, 1] }
                : { scale: 1 }
          }
          transition={isUnlocking ? { repeat: Infinity, duration: 0.9 } : { duration: 0.2 }}
        />
      </svg>
    </div>
  );
};

// ---------------------------------------------------------------------------
// AnimatedPadlock: Candado mecanico con arco articulado
// ---------------------------------------------------------------------------
export interface AnimatedPadlockProps {
  locked?: boolean;
  size?: number;
  className?: string;
}

export const AnimatedPadlock: React.FC<AnimatedPadlockProps> = ({
  locked = true,
  size = 20,
  className,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      {/* Arco del candado: se eleva al desbloquear */}
      <motion.path
        d="M7 11V7a5 5 0 0 1 10 0v4"
        stroke={locked ? "var(--accent)" : "var(--primary)"}
        strokeWidth="1.8"
        strokeLinecap="round"
        animate={
          prefersReduced
            ? {}
            : locked
              ? { y: 0 }
              : { y: -2.5 }
        }
        transition={{ type: "spring", stiffness: 320, damping: 20 }}
      />
      {/* Cuerpo del candado */}
      <rect
        x="4.5"
        y="10.5"
        width="15"
        height="10.5"
        rx="3"
        fill="var(--raised)"
        stroke={locked ? "var(--accent)" : "var(--primary)"}
        strokeWidth="1.7"
      />
      {/* Bocallave */}
      <circle cx="12" cy="15.5" r="1.4" fill="var(--accent)" />
    </svg>
  );
};

// ---------------------------------------------------------------------------
// BitwardenCipherAvatar: Monograma de dominio estilo Bitwarden
// ---------------------------------------------------------------------------
const AVATAR_TONES = [
  "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  "bg-teal-500/15 text-teal-400 border-teal-500/30",
  "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  "bg-lime-500/15 text-lime-400 border-lime-500/30",
];

function extractInitials(name: string, uri?: string): string {
  if (uri) {
    try {
      const host = new URL(uri.startsWith("http") ? uri : `https://${uri}`).hostname.replace(/^www\./, "");
      if (host.length >= 2) return host.slice(0, 2).toUpperCase();
    } catch {
      // Continuar con el nombre
    }
  }
  const clean = name.trim();
  if (!clean) return "KL";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function hashTone(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(h) % AVATAR_TONES.length]!;
}

export interface BitwardenCipherAvatarProps {
  name: string;
  type: "login" | "card" | "identity" | "note";
  uri?: string;
  size?: "sm" | "md";
  className?: string;
}

export const BitwardenCipherAvatar: React.FC<BitwardenCipherAvatarProps> = ({
  name,
  type,
  uri,
  size = "sm",
  className,
}) => {
  const dims = size === "md" ? "h-11 w-11 text-[14px]" : "h-9 w-9 text-[12px]";
  const badgeDims = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  const TypeIcon =
    type === "card" ? CreditCard : type === "identity" ? User : type === "note" ? FileText : KeyRound;

  return (
    <div className={cn("relative shrink-0", className)}>
      <div
        className={cn(
          "flex items-center justify-center rounded-card border font-mono font-semibold tracking-tight",
          dims,
          type === "login"
            ? hashTone(uri || name)
            : "border-border bg-raised text-accent",
        )}
      >
        {type === "login" ? (
          extractInitials(name, uri)
        ) : (
          <TypeIcon className={size === "md" ? "h-5 w-5" : "h-4 w-4"} strokeWidth={1.6} />
        )}
      </div>
      {type === "login" && (
        <span
          className={cn(
            "absolute -bottom-1 -right-1 flex items-center justify-center rounded-full border border-border bg-surface text-accent shadow-sm",
            badgeDims,
          )}
        >
          <KeyRound className="h-2.5 w-2.5" strokeWidth={1.8} />
        </span>
      )}
    </div>
  );
};
