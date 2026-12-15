// Visualizador interactivo de la arquitectura criptografica Zero-Knowledge y huella de clave publica
import React, { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "../utils.js";
import { SpotlightCard } from "./TwentyFirst.js";

export interface CryptoArchitectureCardProps {
  locale?: "es" | "en" | "ca";
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  cacheSealVerified?: boolean;
  rsaBits?: number;
  fingerprintPhrase?: string | null;
  fingerprintHex?: string | null;
  onCopyFingerprint?: (value: string) => void;
  className?: string;
}

export const CryptoArchitectureCard: React.FC<CryptoArchitectureCardProps> = ({
  locale = "es",
  memoryKiB,
  iterations,
  parallelism,
  cacheSealVerified = true,
  rsaBits = 4096,
  fingerprintPhrase,
  fingerprintHex,
  onCopyFingerprint,
  className,
}) => {
  const prefersReduced = useReducedMotion();
  const [copiedFp, setCopiedFp] = useState(false);
  const isEn = locale === "en";
  const memoryMiB = Math.round(memoryKiB / 1024);

  const stages = [
    {
      id: "kdf",
      icon: Cpu,
      title: "Argon2id KDF",
      detail: `${memoryMiB} MiB · t=${iterations} · p=${parallelism}`,
      tag: isEn ? "Memory-hard" : "Anti-GPU",
    },
    {
      id: "hkdf",
      icon: KeyRound,
      title: "HKDF-SHA256",
      detail: isEn ? "4 isolated subkeys" : "4 subclaves aisladas",
      tag: isEn ? "Domain-sep" : "Separado",
    },
    {
      id: "aead",
      icon: Lock,
      title: "AES-256-GCM v2",
      detail: isEn ? "AAD + ISO 7816-4 Pad" : "AAD + Padding ISO",
      tag: isEn ? "Length-hiding" : "Anti-tamaño",
    },
    {
      id: "seal",
      icon: ShieldCheck,
      title: "HMAC-SHA256",
      detail: cacheSealVerified
        ? isEn
          ? "Local seal verified"
          : "Sello local verificado"
        : isEn
          ? "Legacy v1 cache"
          : "Caché v1 heredada",
      tag: `RSA-${rsaBits}`,
    },
  ];

  const handleCopyFp = () => {
    if (!fingerprintPhrase) return;
    const text = fingerprintHex ? `${fingerprintPhrase} (${fingerprintHex})` : fingerprintPhrase;
    if (onCopyFingerprint) {
      onCopyFingerprint(text);
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedFp(true);
    window.setTimeout(() => setCopiedFp(false), 1800);
  };

  return (
    <SpotlightCard className={cn("p-5 klaveo-grid-bg", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-card border border-accent/35 bg-primary/15 text-accent">
            <Sparkles className="h-4 w-4" strokeWidth={1.7} />
          </div>
          <div>
            <h2 className="text-[14px] font-semibold tracking-tight text-text">
              {isEn ? "Zero-Knowledge Cryptographic Pipeline" : "Arquitectura Criptográfica Zero-Knowledge"}
            </h2>
            <p className="text-[12px] text-muted">
              {isEn
                ? "All keys are derived non-extractable in your browser via WebCrypto."
                : "Todas las claves se derivan como no exportables localmente mediante WebCrypto."}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-accent/35 bg-primary/15 px-2.5 py-1 text-[11px] font-medium text-accent">
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          {cacheSealVerified
            ? isEn
              ? "HMAC-SHA256 Verified"
              : "HMAC-SHA256 Verificado"
            : "AES-256-GCM"}
        </span>
      </div>

      {/* Pipeline visual de 4 etapas */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          return (
            <motion.div
              key={stage.id}
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: index * 0.05 }}
              className="flex flex-col justify-between gap-2 rounded-card border border-border bg-bg/90 p-3 transition-colors hover:border-accent/50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-control bg-raised text-accent">
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                </span>
                <span className="rounded-pill border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-muted">
                  {stage.tag}
                </span>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-text">{stage.title}</div>
                <div className="mt-0.5 font-mono text-[11px] text-muted">{stage.detail}</div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Huella verificable de 5 palabras de la clave publica RSA */}
      {fingerprintPhrase && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-bg/90 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Fingerprint className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.6} />
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
                {isEn ? "RSA Public Key Security Fingerprint" : "Huella de Verificación de Clave Pública RSA"}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <code className="font-mono text-[13px] font-semibold text-accent">
                  {fingerprintPhrase}
                </code>
                {fingerprintHex && (
                  <span className="font-mono text-[11px] text-muted">({fingerprintHex})</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyFp}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-border bg-raised px-2.5 text-[12px] text-text transition-colors hover:border-accent/60 hover:text-accent cursor-pointer"
          >
            {copiedFp ? (
              <>
                <Check className="h-3.5 w-3.5 text-accent" strokeWidth={1.6} />
                <span className="text-accent">{isEn ? "Copied" : "Copiada"}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>{isEn ? "Copy" : "Copiar"}</span>
              </>
            )}
          </button>
        </div>
      )}
    </SpotlightCard>
  );
};
