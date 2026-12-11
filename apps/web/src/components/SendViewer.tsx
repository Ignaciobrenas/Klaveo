// Visor zero-knowledge de envios efimeros (/send/:id#<clave>): descifrado exclusivo en el navegador
import React, { useEffect, useState } from "react";
import { ArrowLeft, Check, Clock, Copy, ShieldCheck } from "lucide-react";
import {
  base64UrlToBytes,
  buildCipherAad,
  decryptJson,
  importSymmetricKey,
  zeroize,
} from "@klaveo/crypto";
import type { Locale } from "@klaveo/shared";
import {
  AuthSmokeBackdrop,
  Banner,
  Button,
  KlaveoLogo,
  LocaleToggle,
  type ThemeMode,
  ThemeToggle,
} from "@klaveo/ui";
import { SkeletonLines, Spinner } from "./ui/xevrion-loader-set.js";

export interface SendViewerProps {
  sendId: string;
  keyFragment: string;
  locale: Locale;
  theme: ThemeMode;
  onLocaleChange: (locale: Locale) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onBackToVault: () => void;
}

interface DecryptedSendPayload {
  title: string;
  secretText: string;
  remainingAccesses: number;
  expiresAt: string;
}

export const SendViewer: React.FC<SendViewerProps> = ({
  sendId,
  keyFragment,
  locale,
  theme,
  onLocaleChange,
  onThemeChange,
  onBackToVault,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<DecryptedSendPayload | null>(null);
  const [copied, setCopied] = useState(false);

  const isEn = locale === "en";

  useEffect(() => {
    let active = true;
    const loadAndDecrypt = async () => {
      setLoading(true);
      setError(null);
      try {
        if (!keyFragment) {
          throw new Error(
            isEn
              ? "Missing decryption key in URL fragment (#key)."
              : "Falta la clave de descifrado en el fragmento de la URL (#clave).",
          );
        }
        const res = await fetch(`/api/v1/sends/${encodeURIComponent(sendId)}/access`);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          throw new Error(
            body.error?.message ||
              (isEn
                ? "This ephemeral link has expired or reached its access limit."
                : "Este enlace temporal ha caducado o superado el límite de accesos."),
          );
        }
        const raw = (await res.json()) as {
          dataEnc: string;
          remainingAccesses: number;
          expiresAt: string;
        };
        const rawKeyBytes = base64UrlToBytes(keyFragment);
        let aesKey: CryptoKey;
        try {
          aesKey = await importSymmetricKey(rawKeyBytes, false);
        } finally {
          zeroize(rawKeyBytes);
        }
        const decrypted = await decryptJson<{ title: string; secretText: string }>(
          aesKey,
          raw.dataEnc,
          buildCipherAad({ purpose: "klaveo-send-v1" }),
        ).catch(() =>
          decryptJson<{ title: string; secretText: string }>(aesKey, raw.dataEnc),
        );
        if (active) {
          setPayload({
            title: decrypted.title,
            secretText: decrypted.secretText,
            remainingAccesses: raw.remainingAccesses,
            expiresAt: raw.expiresAt,
          });
        }
      } catch (err) {
        if (active) {
          setError((err as Error).message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAndDecrypt();
    return () => {
      active = false;
    };
  }, [sendId, keyFragment, isEn]);

  const handleCopy = () => {
    if (!payload) return;
    void navigator.clipboard?.writeText(payload.secretText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden klaveo-ambient px-4 py-10">
      <AuthSmokeBackdrop theme={theme} />

      <div className="relative z-10 mb-5 flex w-full max-w-lg items-center justify-between gap-2 rounded-panel border border-border klaveo-glass px-3 py-2 shadow-panel">
        <KlaveoLogo size={22} showWordmark />
        <div className="flex items-center gap-1.5">
          <LocaleToggle locale={locale} onChange={onLocaleChange} />
          <ThemeToggle theme={theme} onChange={onThemeChange} locale={locale} compact />
        </div>
      </div>

      <div className="relative z-10 w-full max-w-lg rounded-panel border border-border klaveo-glass p-7 shadow-elevated">
        <div className="mb-4 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-raised px-2.5 py-0.5 text-caption text-accent">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
            Klaveo Send · Zero-knowledge
          </span>
          <button
            type="button"
            onClick={onBackToVault}
            className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-text cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            {isEn ? "Open Klaveo" : "Ir a Klaveo"}
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-4 py-6">
            <Spinner done={false} label={isEn ? "Decrypting locally" : "Descifrando localmente"} />
            <SkeletonLines
              done={false}
              title={isEn ? "Decrypting secret" : "Descifrando secreto"}
              detail="AES-256-GCM"
              className="w-60"
            />
          </div>
        ) : error ? (
          <div className="flex flex-col gap-4">
            <Banner variant="danger">{error}</Banner>
            <Button variant="secondary" onClick={onBackToVault}>
              {isEn ? "Return to Klaveo" : "Volver a Klaveo"}
            </Button>
          </div>
        ) : payload ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Spinner done={true} doneLabel={isEn ? "Decrypted" : "Descifrado"} />
              <div>
                <h1 className="text-title text-text">{payload.title}</h1>
                <p className="text-caption">
                  {isEn
                    ? "Decrypted locally in your browser. The server never saw this key."
                    : "Descifrado localmente en tu navegador. El servidor nunca vio la clave."}
                </p>
              </div>
            </div>

            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-card border border-border bg-bg p-4 text-[14px] text-accent text-secret">
              {payload.secretText}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-caption">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                {isEn
                  ? `Remaining views: ${payload.remainingAccesses}`
                  : `Accesos restantes: ${payload.remainingAccesses}`}
              </span>
              <Button size="compact" onClick={handleCopy}>
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {isEn ? "Copied" : "Copiado"}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {isEn ? "Copy secret" : "Copiar secreto"}
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
