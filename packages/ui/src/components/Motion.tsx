// Primitivas de animacion (Framer Motion) y medidores SVG animados para TOTP y puntuacion de seguridad
import React from "react";
import { motion, MotionConfig } from "framer-motion";
import { cn } from "../utils.js";

const EASE_OUT: [number, number, number, number] = [0.25, 0.1, 0.25, 1];

/**
 * Proveedor global de animaciones respetando la preferencia del sistema prefers-reduced-motion.
 */
export const KlaveoMotionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <MotionConfig reducedMotion="user">{children}</MotionConfig>
);

/**
 * Contenedor animado para transiciones suaves entre pantallas (propiedades solo compositor: transform y opacity).
 */
export const AnimatedPage: React.FC<{
  children: React.ReactNode;
  className?: string;
  pageKey?: string;
}> = ({ children, className, pageKey }) => (
  <motion.div
    key={pageKey}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -6 }}
    transition={{ duration: 0.2, ease: EASE_OUT }}
    className={className}
  >
    {children}
  </motion.div>
);

/**
 * Tarjeta redondeada con entrada escalonada (stagger) y micro-interaccion sutil al pasar el cursor.
 */
export const MotionCard: React.FC<{
  children: React.ReactNode;
  index?: number;
  className?: string;
  interactive?: boolean;
}> = ({ children, index = 0, className, interactive = true }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{
      duration: 0.24,
      delay: Math.min(index * 0.045, 0.32),
      ease: EASE_OUT,
    }}
    className={cn(
      "rounded-panel border border-border bg-surface shadow-panel transition-all duration-200 ease-out",
      interactive && "hover:-translate-y-0.5 hover:border-accent/45",
      className,
    )}
  >
    {children}
  </motion.div>
);

/**
 * Anillo circular SVG animado para cuenta atras de codigos 2FA TOTP (30 s / 60 s).
 */
export interface TotpRingProps {
  remainingSeconds: number;
  period?: number;
  size?: number;
  className?: string;
}

export const TotpRing: React.FC<TotpRingProps> = ({
  remainingSeconds,
  period = 30,
  size = 44,
  className,
}) => {
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(1, remainingSeconds / period));
  const dashOffset = circumference * (1 - fraction);

  const strokeColor =
    remainingSeconds <= 3
      ? "var(--danger)"
      : remainingSeconds <= 7
        ? "var(--warning)"
        : "var(--accent)";

  return (
    <div
      className={cn("relative inline-flex items-center justify-center shrink-0", className)}
      style={{ width: size, height: size }}
      aria-label={`${remainingSeconds} s`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.35, ease: "linear" }}
        />
      </svg>
      <span
        className="absolute text-[11px] font-semibold text-secret"
        style={{ color: remainingSeconds <= 3 ? "var(--danger)" : "var(--text)" }}
      >
        {remainingSeconds}
      </span>
    </div>
  );
};

/**
 * Medidor circular radial animado (0..100) para puntuacion de salud de boveda u organizacion.
 */
export interface ScoreGaugeProps {
  score: number;
  label: string;
  size?: number;
  className?: string;
}

export const ScoreGauge: React.FC<ScoreGaugeProps> = ({
  score,
  label,
  size = 112,
  className,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const strokeWidth = 8;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  const strokeColor =
    clamped >= 80
      ? "var(--primary)"
      : clamped >= 55
        ? "var(--warning)"
        : "var(--danger)";

  return (
    <div className={cn("inline-flex flex-col items-center gap-1.5", className)}>
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: targetOffset }}
            transition={{ duration: 0.75, ease: EASE_OUT }}
          />
        </svg>
        <div className="absolute flex flex-col items-center">
          <span className="text-[24px] font-semibold leading-none text-text text-secret">
            {clamped}
          </span>
          <span className="text-[10px] text-muted">/ 100</span>
        </div>
      </div>
      <span className="text-caption font-medium">{label}</span>
    </div>
  );
};
