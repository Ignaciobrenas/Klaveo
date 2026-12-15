// Animaciones vectoriales de caja fuerte, candado mecanico y avatares estilo Bitwarden para Klaveo
import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CreditCard, FileText, KeyRound, User } from "lucide-react";
import { cn } from "../utils.js";

// ---------------------------------------------------------------------------
// VaultSafeDial: Caja fuerte mecanica de precision (estilo plano sin gradientes)
// Incluye chasis blindado, bisagras, 3 pernos laterales + 2 verticales retractiles,
// engranaje interno contrarrotatorio, dial graduado de 24 muescas, volante de 3 radios
// con secuencia real de combinacion bancaria y LED de estado.
// ---------------------------------------------------------------------------
export interface VaultSafeDialProps {
  state?: "locked" | "unlocking" | "unlocked";
  size?: number;
  className?: string;
}

const DIAL_TICKS = Array.from({ length: 24 }, (_, idx) => idx * 15);
const GEAR_TEETH = Array.from({ length: 12 }, (_, idx) => idx * 30);

export const VaultSafeDial: React.FC<VaultSafeDialProps> = ({
  state = "locked",
  size = 64,
  className,
}) => {
  const prefersReduced = useReducedMotion();
  const isUnlocking = state === "unlocking";
  const isUnlocked = state === "unlocked";

  return (
    <motion.div
      className={cn("relative inline-flex items-center justify-center shrink-0 select-none", className)}
      style={{ width: size, height: size }}
      whileHover={prefersReduced || isUnlocking ? undefined : { scale: 1.04 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 96 96" fill="none">
        {/* Bisagras blindadas derechas */}
        <rect x="86" y="21" width="5" height="14" rx="2" fill="var(--border)" />
        <rect x="86" y="61" width="5" height="14" rx="2" fill="var(--border)" />

        {/* Chasis exterior de acero blindado */}
        <rect
          x="5"
          y="5"
          width="82"
          height="86"
          rx="16"
          fill="var(--surface)"
          stroke="var(--border)"
          strokeWidth="2.5"
        />

        {/* Marco interior empotrado de la puerta */}
        <motion.rect
          x="12"
          y="12"
          width="68"
          height="72"
          rx="11"
          fill="var(--bg)"
          stroke={isUnlocked ? "var(--accent)" : "var(--primary)"}
          strokeWidth="1.75"
          animate={{ strokeOpacity: isUnlocked ? 0.95 : isUnlocking ? 0.8 : 0.45 }}
          transition={{ duration: 0.25 }}
        />

        {/* 4 remaches estructurales en las esquinas */}
        <circle cx="17.5" cy="17.5" r="1.75" fill="var(--border)" />
        <circle cx="74.5" cy="17.5" r="1.75" fill="var(--border)" />
        <circle cx="17.5" cy="78.5" r="1.75" fill="var(--border)" />
        <circle cx="74.5" cy="78.5" r="1.75" fill="var(--border)" />

        {/* LED indicador de estado en esquina superior derecha */}
        <motion.circle
          cx="70"
          cy="21"
          r="2.6"
          fill={isUnlocked ? "var(--accent)" : isUnlocking ? "var(--warning)" : "var(--text-muted)"}
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { opacity: [1, 0.25, 1] }
                : { opacity: isUnlocked ? 1 : 0.65 }
          }
          transition={isUnlocking ? { repeat: Infinity, duration: 0.55 } : { duration: 0.2 }}
        />

        {/* 3 pernos de cierre pesados a la izquierda (se retraen en cascada al desbloquear) */}
        {[28, 45, 62].map((yPos, idx) => (
          <motion.g key={yPos}>
            <rect x="8" y={yPos} width="10" height="6" rx="1.5" fill="var(--raised)" />
            <motion.rect
              y={yPos + 0.75}
              width="9"
              height="4.5"
              rx="1.25"
              fill={isUnlocked ? "var(--primary)" : "var(--accent)"}
              animate={
                prefersReduced
                  ? { x: isUnlocked ? 12 : 7 }
                  : isUnlocked
                    ? { x: 13 }
                    : isUnlocking
                      ? { x: [7, 9.5, 7.5, 11, 7] }
                      : { x: 7 }
              }
              transition={
                isUnlocking
                  ? { repeat: Infinity, duration: 1.6, delay: idx * 0.12, ease: "easeInOut" }
                  : { type: "spring", stiffness: 320, damping: 20, delay: idx * 0.05 }
              }
            />
          </motion.g>
        ))}

        {/* 2 pasadores verticales auxiliares (superior e inferior) */}
        <motion.rect
          x="43.5"
          width="5"
          height="7"
          rx="1.5"
          fill={isUnlocked ? "var(--primary)" : "var(--accent)"}
          animate={{ y: isUnlocked ? 14 : 9 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
        />
        <motion.rect
          x="43.5"
          width="5"
          height="7"
          rx="1.5"
          fill={isUnlocked ? "var(--primary)" : "var(--accent)"}
          animate={{ y: isUnlocked ? 75 : 80 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
        />

        {/* Engranaje interno contrarrotatorio */}
        <motion.g
          style={{ originX: "46px", originY: "48px" }}
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { rotate: [0, -110, -110, 65, 65, -240, -360] }
                : isUnlocked
                  ? { rotate: -60 }
                  : { rotate: 0 }
          }
          transition={
            isUnlocking
              ? { repeat: Infinity, duration: 2.6, ease: "easeInOut" }
              : { type: "spring", stiffness: 180, damping: 18 }
          }
        >
          <circle
            cx="46"
            cy="48"
            r="23"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          {GEAR_TEETH.map((deg) => (
            <rect
              key={deg}
              x="44.25"
              y="22"
              width="3.5"
              height="4.5"
              rx="1"
              fill="var(--border)"
              transform={`rotate(${deg} 46 48)`}
            />
          ))}
        </motion.g>

        {/* Marca fija de alineacion superior */}
        <polygon points="46,23.5 43.2,19 48.8,19" fill="var(--accent)" />

        {/* Dial de combinacion graduado (24 muescas) + Volante de 3 radios */}
        <motion.g
          style={{ originX: "46px", originY: "48px" }}
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { rotate: [0, 150, 150, -90, -90, 235, 235, 360] }
                : isUnlocked
                  ? { rotate: 120 }
                  : { rotate: 0 }
          }
          transition={
            isUnlocking
              ? { repeat: Infinity, duration: 2.6, ease: "easeInOut" }
              : { type: "spring", stiffness: 210, damping: 18 }
          }
        >
          {/* Disco principal del dial */}
          <circle
            cx="46"
            cy="48"
            r="19.5"
            fill="var(--raised)"
            stroke={isUnlocked ? "var(--accent)" : "var(--primary)"}
            strokeWidth="2"
          />

          {/* 24 muescas de precision alrededor del dial */}
          {DIAL_TICKS.map((deg) => {
            const major = deg % 90 === 0;
            return (
              <line
                key={deg}
                x1="46"
                y1={major ? "30.5" : "31.5"}
                x2="46"
                y2={major ? "35" : "33.5"}
                stroke={major ? "var(--accent)" : "var(--text-muted)"}
                strokeWidth={major ? "1.8" : "1"}
                strokeLinecap="round"
                transform={`rotate(${deg} 46 48)`}
              />
            );
          })}

          {/* Aro interior del volante */}
          <circle
            cx="46"
            cy="48"
            r="12"
            fill="var(--bg)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />

          {/* 3 radios mecanicos del volante de caja fuerte */}
          {[0, 120, 240].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 46 48)`}>
              <line
                x1="46"
                y1="48"
                x2="46"
                y2="37.5"
                stroke={isUnlocked ? "var(--accent)" : "var(--text)"}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle
                cx="46"
                cy="37"
                r="2.1"
                fill={isUnlocked ? "var(--accent)" : "var(--primary)"}
              />
            </g>
          ))}
        </motion.g>

        {/* Nucleo central fijo con icono de desbloqueo */}
        <motion.circle
          cx="46"
          cy="48"
          r="6.5"
          fill={isUnlocked ? "var(--primary)" : "var(--surface)"}
          stroke={isUnlocked ? "var(--accent)" : "var(--primary)"}
          strokeWidth="1.75"
          animate={
            prefersReduced
              ? {}
              : isUnlocking
                ? { scale: [1, 1.12, 1] }
                : { scale: 1 }
          }
          transition={isUnlocking ? { repeat: Infinity, duration: 0.85 } : { duration: 0.2 }}
        />

        {isUnlocked ? (
          <motion.path
            d="M43 48.2 L45.1 50.3 L49.3 45.8"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
          />
        ) : (
          <circle cx="46" cy="48" r="2.2" fill="var(--accent)" />
        )}
      </svg>
    </motion.div>
  );
};

// ---------------------------------------------------------------------------
// AnimatedPadlock: Candado mecanico con arco articulado y pivote real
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
      {/* Arco del candado: se eleva y pivota al abrirse */}
      <motion.path
        d="M7 11V7a5 5 0 0 1 10 0v4"
        stroke={locked ? "var(--accent)" : "var(--primary)"}
        strokeWidth="1.8"
        strokeLinecap="round"
        style={{ originX: "17px", originY: "11px" }}
        animate={
          prefersReduced
            ? {}
            : locked
              ? { y: 0, rotate: 0 }
              : { y: -2.2, rotate: 18 }
        }
        transition={{ type: "spring", stiffness: 320, damping: 18 }}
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
      <circle cx="12" cy="15.2" r="1.4" fill="var(--accent)" />
      <line x1="12" y1="16.5" x2="12" y2="18.2" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" />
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
