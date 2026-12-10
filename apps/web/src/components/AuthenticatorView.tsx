// Autenticador 2FA interno de Klaveo: codigos TOTP con anillo animado, siguiente codigo, escaner QR camara/imagen/pegado y migracion Google Authenticator
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  ImageUp,
  KeyRound,
  Link2,
  Pin,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import jsQR from "jsqr";
import QRCode from "qrcode";
import {
  buildOtpAuthUri,
  generateTotpWithNext,
  parseAnyOtpAuthInput,
  type TotpAlgorithm,
} from "@klaveo/crypto";
import { type AuthenticatorAccount, type Locale, translate } from "@klaveo/shared";
import {
  Badge,
  Banner,
  Button,
  Dialog,
  EmptyState,
  Input,
  MotionCard,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TotpRing,
} from "@klaveo/ui";
import type { VaultCipher } from "../state/vaultStore.js";

export interface UnifiedTotpItem {
  id: string;
  issuer: string;
  accountName: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  period: number;
  pinned: boolean;
  linkedCipherId: string | null;
}

interface LiveCodeState {
  code: string;
  nextCode: string;
  remainingSeconds: number;
  period: number;
}

export interface AuthenticatorViewProps {
  locale: Locale;
  ciphers: VaultCipher[];
  standaloneAccounts: AuthenticatorAccount[];
  onAddAccounts: (accounts: AuthenticatorAccount[]) => void;
  onTogglePin: (id: string) => void;
  onRemoveStandalone: (id: string) => void;
  onOpenVaultCipher: (cipherId: string) => void;
  onCopySecret: (label: string, value: string) => void;
  onNotify: (msg: string) => void;
}

function formatOtpCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  return code;
}

/**
 * Decodifica un codigo QR desde una imagen (File o Blob) ejecutandose 100 % localmente en canvas.
 */
async function decodeQrFromImageBlob(blob: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth",
  });
  bitmap.close();
  return result?.data ?? null;
}

export const AuthenticatorView: React.FC<AuthenticatorViewProps> = ({
  locale,
  ciphers,
  standaloneAccounts,
  onAddAccounts,
  onTogglePin,
  onRemoveStandalone,
  onOpenVaultCipher,
  onCopySecret,
  onNotify,
}) => {
  const t = useCallback(
    (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const [query, setQuery] = useState("");
  const [liveMap, setLiveMap] = useState<Record<string, LiveCodeState>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [qrExportItem, setQrExportItem] = useState<UnifiedTotpItem | null>(null);
  const [qrExportDataUrl, setQrExportDataUrl] = useState<string>("");

  // Unificar cuentas TOTP enlazadas en la boveda con cuentas independientes del autenticador
  const unifiedItems = useMemo<UnifiedTotpItem[]>(() => {
    const fromVault: UnifiedTotpItem[] = ciphers
      .filter((c) => !c.deletedAt && c.type === "login" && Boolean(c.data.login?.totpSecret))
      .map((c) => ({
        id: `vault:${c.id}`,
        issuer: c.data.name,
        accountName: c.data.login?.username ?? "",
        secret: c.data.login!.totpSecret!,
        algorithm: "SHA-1",
        digits: 6,
        period: 30,
        pinned: c.favorite,
        linkedCipherId: c.id,
      }));

    const standalone: UnifiedTotpItem[] = standaloneAccounts.map((a) => ({
      id: a.id,
      issuer: a.issuer,
      accountName: a.accountName,
      secret: a.secret,
      algorithm: a.algorithm,
      digits: a.digits,
      period: a.period,
      pinned: a.pinned,
      linkedCipherId: a.linkedCipherId,
    }));

    return [...fromVault, ...standalone].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.issuer.localeCompare(b.issuer);
    });
  }, [ciphers, standaloneAccounts]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return unifiedItems;
    return unifiedItems.filter(
      (i) =>
        i.issuer.toLowerCase().includes(q) || i.accountName.toLowerCase().includes(q),
    );
  }, [unifiedItems, query]);

  // Refresco en tiempo real cada segundo con codigo actual y siguiente codigo del proximo intervalo
  useEffect(() => {
    let mounted = true;
    const tick = async () => {
      const next: Record<string, LiveCodeState> = {};
      for (const item of unifiedItems) {
        try {
          const r = await generateTotpWithNext({
            secret: item.secret,
            algorithm: item.algorithm,
            digits: item.digits,
            period: item.period,
          });
          next[item.id] = {
            code: r.code,
            nextCode: r.nextCode,
            remainingSeconds: r.remainingSeconds,
            period: r.period,
          };
        } catch {
          // Ignorar secretos mal formados
        }
      }
      if (mounted) setLiveMap(next);
    };
    void tick();
    const id = window.setInterval(() => void tick(), 1000);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, [unifiedItems]);

  // Generar QR de respaldo localmente al abrir el dialogo de exportacion
  useEffect(() => {
    if (!qrExportItem) {
      setQrExportDataUrl("");
      return;
    }
    const uri = buildOtpAuthUri({
      issuer: qrExportItem.issuer,
      accountName: qrExportItem.accountName || qrExportItem.issuer,
      secret: qrExportItem.secret,
      algorithm: qrExportItem.algorithm,
      digits: qrExportItem.digits,
      period: qrExportItem.period,
    });
    void QRCode.toDataURL(uri, {
      width: 220,
      margin: 2,
      color: { dark: "#0F1D17", light: "#FFFFFF" },
    }).then(setQrExportDataUrl);
  }, [qrExportItem]);

  const handleCopyItem = (item: UnifiedTotpItem) => {
    const live = liveMap[item.id];
    if (!live) return;
    onCopySecret(`2FA ${item.issuer}`, live.code);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-title text-text">{t("auth2fa.title")}</h1>
          <p className="mt-1 text-caption">{t("auth2fa.subtitle")}</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" strokeWidth={1.6} />
          {t("auth2fa.addAccount")}
        </Button>
      </header>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          strokeWidth={1.5}
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("auth2fa.searchPlaceholder")}
          className="h-10 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-[13px] text-text placeholder:text-muted focus:border-accent"
        />
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" strokeWidth={1.5} />}
          title={t("auth2fa.emptyTitle")}
          description={t("auth2fa.emptyDesc")}
          action={
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              {t("auth2fa.addAccount")}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item, idx) => {
            const live = liveMap[item.id];
            const isCopied = copiedId === item.id;
            return (
              <MotionCard key={item.id} index={idx} className="p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card border border-border bg-raised text-accent font-semibold text-[15px]">
                      {item.issuer.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-[15px] font-semibold text-text">
                          {item.issuer}
                        </h3>
                        <Badge variant={item.linkedCipherId ? "primary" : "info"}>
                          {item.linkedCipherId ? t("auth2fa.linkedVault") : t("auth2fa.standalone")}
                        </Badge>
                      </div>
                      <p className="truncate text-caption">{item.accountName || "-"}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!item.linkedCipherId && (
                      <button
                        type="button"
                        onClick={() => onTogglePin(item.id)}
                        title={item.pinned ? t("auth2fa.unpinAccount") : t("auth2fa.pinAccount")}
                        aria-label={item.pinned ? t("auth2fa.unpinAccount") : t("auth2fa.pinAccount")}
                        className={`flex h-8 w-8 items-center justify-center rounded-control transition-colors cursor-pointer ${
                          item.pinned
                            ? "text-accent bg-raised"
                            : "text-muted hover:bg-raised hover:text-text"
                        }`}
                      >
                        <Pin className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setQrExportItem(item)}
                      title={t("auth2fa.showQr")}
                      aria-label={t("auth2fa.showQr")}
                      className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                    >
                      <QrCode className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    {item.linkedCipherId ? (
                      <button
                        type="button"
                        onClick={() => onOpenVaultCipher(item.linkedCipherId!)}
                        title={t("common.open")}
                        aria-label={t("common.open")}
                        className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                      >
                        <Link2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRemoveStandalone(item.id)}
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                        className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-danger/15 hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-card border border-border bg-bg px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleCopyItem(item)}
                    className="flex flex-col items-start text-left cursor-pointer group"
                  >
                    <span className="text-[26px] font-semibold tracking-[0.14em] text-accent text-secret transition-colors group-hover:text-text">
                      {live ? formatOtpCode(live.code) : "--- ---"}
                    </span>
                    <span className="mt-0.5 text-[11px] text-muted text-secret">
                      {live
                        ? t("auth2fa.nextCode", { code: formatOtpCode(live.nextCode) })
                        : ""}
                    </span>
                  </button>

                  <div className="flex items-center gap-3">
                    {live && (
                      <TotpRing
                        remainingSeconds={live.remainingSeconds}
                        period={live.period}
                        size={44}
                      />
                    )}
                    <Button
                      size="compact"
                      variant={isCopied ? "primary" : "secondary"}
                      onClick={() => handleCopyItem(item)}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                          {t("common.copied")}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                          {t("common.copy")}
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </MotionCard>
            );
          })}
        </div>
      )}

      {/* Dialogo para captar o anadir cuenta 2FA (Camara, Imagen/Pegar QR o URI/Manual) */}
      <AddTwoFactorDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        locale={locale}
        onCaptured={(accounts) => {
          onAddAccounts(accounts);
          onNotify(t("auth2fa.qrCapturedToast", { count: accounts.length }));
          setAddOpen(false);
        }}
      />

      {/* Dialogo de exportacion de QR de respaldo */}
      <Dialog
        open={Boolean(qrExportItem)}
        onOpenChange={(open) => {
          if (!open) setQrExportItem(null);
        }}
        title={qrExportItem ? `${t("auth2fa.qrExportTitle")} · ${qrExportItem.issuer}` : ""}
        description={t("auth2fa.qrExportDesc")}
      >
        {qrExportDataUrl && (
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="rounded-panel border border-border bg-white p-3 shadow-panel">
              <img
                src={qrExportDataUrl}
                alt={qrExportItem?.issuer ?? "QR"}
                width={220}
                height={220}
                className="rounded-control"
              />
            </div>
            <div className="text-caption text-center">{qrExportItem?.accountName}</div>
          </div>
        )}
      </Dialog>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Dialogo multi-modo para captar codigos 2FA (camara, imagen/pegado y URI/manual)
// ---------------------------------------------------------------------------
const AddTwoFactorDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: Locale;
  onCaptured: (accounts: AuthenticatorAccount[]) => void;
}> = ({ open, onOpenChange, locale, onCaptured }) => {
  const t = useCallback(
    (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const [mode, setMode] = useState<"upload" | "camera" | "manual">("upload");
  const [error, setError] = useState<string | null>(null);

  // Estado para modo manual / URI
  const [rawInput, setRawInput] = useState("");
  const [issuer, setIssuer] = useState("");
  const [accountName, setAccountName] = useState("");
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>("SHA-1");
  const [digits, setDigits] = useState<6 | 8>(6);
  const [period, setPeriod] = useState(30);
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  // Estado de camara en vivo
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const ingestOtpText = useCallback(
    (text: string): boolean => {
      try {
        const parsedList = parseAnyOtpAuthInput(text);
        if (parsedList.length === 0) return false;
        const accounts: AuthenticatorAccount[] = parsedList.map((p) => ({
          id: crypto.randomUUID(),
          issuer: p.issuer || issuer.trim() || "Servicio 2FA",
          accountName:
            (p.label.includes(":") ? p.label.split(":").slice(1).join(":") : p.label) ||
            accountName.trim(),
          secret: p.secret,
          algorithm: p.algorithm,
          digits: p.digits === 8 ? 8 : 6,
          period: p.period || 30,
          pinned: false,
          linkedCipherId: null,
          createdAt: new Date().toISOString(),
        }));
        stopCamera();
        setError(null);
        onCaptured(accounts);
        return true;
      } catch (err) {
        setError((err as Error).message || t("auth2fa.qrNotFound"));
        return false;
      }
    },
    [issuer, accountName, stopCamera, onCaptured, t],
  );

  // Detener camara al cerrar dialogo o cambiar de pestana
  useEffect(() => {
    if (!open || mode !== "camera") {
      stopCamera();
    }
  }, [open, mode, stopCamera]);

  // Escuchar pegado de capturas QR con Ctrl+V mientras el dialogo esta abierto
  useEffect(() => {
    if (!open) return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const decoded = await decodeQrFromImageBlob(blob);
          if (decoded) {
            ingestOtpText(decoded);
          } else {
            setError(t("auth2fa.qrNotFound"));
          }
          return;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, ingestOtpText, t]);

  // Iniciar camara y escanear fotogramas cada 320 ms con jsQR
  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t("auth2fa.cameraUnavailable"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setError(t("auth2fa.cameraUnavailable"));
    }
  };

  useEffect(() => {
    if (!cameraActive) return;
    const canvas = document.createElement("canvas");
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = jsQR(data.data, data.width, data.height);
      if (qr?.data) {
        ingestOtpText(qr.data);
      }
    }, 320);
    return () => window.clearInterval(timer);
  }, [cameraActive, ingestOtpText]);

  // Vista previa en vivo del codigo al escribir secreto manual o URI
  useEffect(() => {
    if (!rawInput.trim()) {
      setPreviewCode(null);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const list = parseAnyOtpAuthInput(rawInput);
        const first = list[0];
        if (!first) return;
        const r = await generateTotpWithNext({
          secret: first.secret,
          algorithm: first.algorithm,
          digits: first.digits,
          period: first.period,
        });
        if (active) setPreviewCode(formatOtpCode(r.code));
      } catch {
        if (active) setPreviewCode(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [rawInput]);

  const handleImageFile = async (file?: File | null) => {
    if (!file) return;
    setError(null);
    const decoded = await decodeQrFromImageBlob(file);
    if (!decoded) {
      setError(t("auth2fa.qrNotFound"));
      return;
    }
    ingestOtpText(decoded);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawInput.trim()) return;
    if (rawInput.trim().toLowerCase().startsWith("otpauth")) {
      ingestOtpText(rawInput);
      return;
    }
    const cleanSecret = rawInput.replace(/\s+/g, "").toUpperCase();
    onCaptured([
      {
        id: crypto.randomUUID(),
        issuer: issuer.trim() || "Servicio 2FA",
        accountName: accountName.trim(),
        secret: cleanSecret,
        algorithm,
        digits,
        period,
        pinned: false,
        linkedCipherId: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    setRawInput("");
    setIssuer("");
    setAccountName("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          stopCamera();
          setError(null);
        }
        onOpenChange(next);
      }}
      title={t("auth2fa.addAccount")}
      maxWidthClass="max-w-xl"
    >
      <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
        <TabsList className="w-full">
          <TabsTrigger value="upload">
            <ImageUp className="h-3.5 w-3.5" strokeWidth={1.6} />
            {t("auth2fa.uploadQr")}
          </TabsTrigger>
          <TabsTrigger value="camera">
            <Camera className="h-3.5 w-3.5" strokeWidth={1.6} />
            {t("auth2fa.scanCamera")}
          </TabsTrigger>
          <TabsTrigger value="manual">
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.6} />
            {t("auth2fa.manualOrUri")}
          </TabsTrigger>
        </TabsList>

        {error && (
          <div className="mt-4">
            <Banner variant="danger">{error}</Banner>
          </div>
        )}

        <TabsContent value="upload" className="mt-4">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleImageFile(e.dataTransfer.files?.[0]);
            }}
            className="flex flex-col items-center justify-center gap-3 rounded-panel border-2 border-dashed border-border bg-bg px-6 py-10 text-center transition-colors hover:border-accent cursor-pointer"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-card border border-border bg-surface text-accent">
              <QrCode className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <div className="text-[14px] font-medium text-text">{t("auth2fa.dropQrTitle")}</div>
            <div className="max-w-sm text-caption">{t("auth2fa.dropQrDesc")}</div>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void handleImageFile(e.target.files?.[0])}
            />
          </label>
        </TabsContent>

        <TabsContent value="camera" className="mt-4 flex flex-col gap-4">
          <p className="text-caption">{t("auth2fa.cameraHint")}</p>
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-panel border border-border bg-bg">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraActive ? "block" : "hidden"}`}
            />
            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-44 w-44 rounded-panel border-2 border-accent overflow-hidden">
                  <div className="klaveo-scan-line h-0.5 w-full bg-accent shadow-[0_0_12px_var(--accent)]" />
                </div>
              </div>
            ) : (
              <Button onClick={() => void startCamera()}>
                <Camera className="h-4 w-4" strokeWidth={1.5} />
                {t("auth2fa.scanCamera")}
              </Button>
            )}
          </div>
          {cameraActive && (
            <div className="flex justify-end">
              <Button variant="secondary" size="compact" onClick={stopCamera}>
                <X className="h-4 w-4" strokeWidth={1.5} />
                {t("auth2fa.stopCamera")}
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="manual" className="mt-4">
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-3.5">
            <Input
              label={t("auth2fa.uriOrSecretLabel")}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="otpauth://totp/GitHub:user@company.com?secret=JBSWY3DPEHPK3PXP..."
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={t("auth2fa.issuerLabel")}
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                placeholder={t("auth2fa.issuerPlaceholder")}
              />
              <Input
                label={t("auth2fa.accountLabel")}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder={t("auth.emailPlaceholder")}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Select
                label={t("auth2fa.algorithmLabel")}
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value as TotpAlgorithm)}
                options={[
                  { value: "SHA-1", label: "SHA-1" },
                  { value: "SHA-256", label: "SHA-256" },
                  { value: "SHA-512", label: "SHA-512" },
                ]}
              />
              <Select
                label={t("auth2fa.digitsLabel")}
                value={String(digits)}
                onChange={(e) => setDigits(Number(e.target.value) === 8 ? 8 : 6)}
                options={[
                  { value: "6", label: "6" },
                  { value: "8", label: "8" },
                ]}
              />
              <Select
                label={t("auth2fa.periodLabel")}
                value={String(period)}
                onChange={(e) => setPeriod(Number(e.target.value) || 30)}
                options={[
                  { value: "30", label: "30 s" },
                  { value: "60", label: "60 s" },
                ]}
              />
            </div>

            {previewCode && (
              <div className="flex items-center justify-between rounded-card border border-border bg-bg px-4 py-2.5">
                <span className="text-caption">{t("auth2fa.livePreview")}</span>
                <span className="text-[18px] font-semibold tracking-widest text-accent text-secret">
                  {previewCode}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit">{t("common.save")}</Button>
            </div>
          </form>
        </TabsContent>
      </Tabs>
    </Dialog>
  );
};
