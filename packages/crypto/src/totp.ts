// Implementacion de TOTP (RFC 6238) y HOTP (RFC 4226) mediante WebCrypto HMAC
import {
  base32ToBytes,
  bytesToBase32,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
} from "./encoding.js";

export type TotpAlgorithm = "SHA-1" | "SHA-256" | "SHA-512";

export interface TotpOptions {
  /** Secreto codificado en Base32 o en bytes crudos */
  secret: string | Uint8Array;
  /** Algoritmo HMAC (por defecto SHA-1 segun RFC 6238) */
  algorithm?: TotpAlgorithm;
  /** Numero de digitos del codigo (6 u 8, por defecto 6) */
  digits?: number;
  /** Periodo en segundos (por defecto 30) */
  period?: number;
  /** Instante Unix en milisegundos (por defecto Date.now()) */
  timestampMs?: number;
}

export interface ParsedOtpAuthUri {
  type: "totp";
  label: string;
  issuer: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

/**
 * Genera un secreto aleatorio de 20 bytes codificado en Base32 para configurar 2FA TOTP.
 */
export function generateTotpSecret(byteLength = 20): string {
  return bytesToBase32(randomBytes(byteLength));
}

/**
 * Normaliza el nombre del algoritmo recibido en URIs otpauth:// a la nomenclatura de WebCrypto.
 */
function normalizeAlgorithm(raw?: string | null): TotpAlgorithm {
  const upper = (raw ?? "SHA1").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (upper === "SHA256") return "SHA-256";
  if (upper === "SHA512") return "SHA-512";
  return "SHA-1";
}

/**
 * Calcula un codigo HOTP (RFC 4226) para un contador de 64 bits.
 */
export async function generateHotp(params: {
  secretBytes: Uint8Array;
  counter: bigint;
  algorithm?: TotpAlgorithm;
  digits?: number;
}): Promise<string> {
  const algorithm = params.algorithm ?? "SHA-1";
  const digits = params.digits ?? 6;
  if (digits < 6 || digits > 10) {
    throw new RangeError("Los digitos TOTP/HOTP deben estar entre 6 y 10");
  }

  // Empaquetado big-endian de 8 bytes para el contador
  const counterBytes = new Uint8Array(8);
  const view = new DataView(counterBytes.buffer);
  view.setBigUint64(0, params.counter, false);

  const subtle = getWebCrypto().subtle;
  const hmacKey = await subtle.importKey(
    "raw",
    toArrayBuffer(params.secretBytes),
    { name: "HMAC", hash: { name: algorithm } },
    false,
    ["sign"],
  );

  const digest = new Uint8Array(
    await subtle.sign("HMAC", hmacKey, toArrayBuffer(counterBytes)),
  );
  const offset = digest[digest.length - 1]! & 0x0f;
  const binaryCode =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);

  const mod = 10 ** digits;
  return String(binaryCode % mod).padStart(digits, "0");
}

/**
 * Calcula un codigo TOTP (RFC 6238) junto con los segundos restantes del intervalo actual.
 */
export async function generateTotp(
  options: TotpOptions,
): Promise<{ code: string; remainingSeconds: number; period: number }> {
  const period = options.period ?? 30;
  const digits = options.digits ?? 6;
  const algorithm = options.algorithm ?? "SHA-1";
  const timestampSec = Math.floor((options.timestampMs ?? Date.now()) / 1000);
  const counter = BigInt(Math.floor(timestampSec / period));
  const secretBytes =
    typeof options.secret === "string" ? base32ToBytes(options.secret) : options.secret;

  const code = await generateHotp({
    secretBytes,
    counter,
    algorithm,
    digits,
  });

  const elapsed = ((timestampSec % period) + period) % period;
  const remainingSeconds = period - elapsed;

  return { code, remainingSeconds, period };
}

/**
 * Valida un codigo TOTP permitiendo una ventana de desfase de reloj (+/- window pasos).
 */
export async function verifyTotp(
  token: string,
  options: TotpOptions & { window?: number },
): Promise<boolean> {
  const cleanToken = token.replace(/\s+/g, "");
  const period = options.period ?? 30;
  const windowSteps = options.window ?? 1;
  const baseMs = options.timestampMs ?? Date.now();

  for (let step = -windowSteps; step <= windowSteps; step++) {
    const { code } = await generateTotp({
      ...options,
      timestampMs: baseMs + step * period * 1000,
    });
    if (code === cleanToken) {
      return true;
    }
  }
  return false;
}

/**
 * Construye una URI estandar otpauth://totp/... para codificar en QR.
 */
export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secret: string;
  algorithm?: TotpAlgorithm;
  digits?: number;
  period?: number;
}): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  const query = new URLSearchParams({
    secret: params.secret.replace(/\s+/g, "").toUpperCase(),
    issuer: params.issuer,
    algorithm: (params.algorithm ?? "SHA-1").replace("-", ""),
    digits: String(params.digits ?? 6),
    period: String(params.period ?? 30),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/**
 * Analiza una URI otpauth://totp/... o un secreto Base32 directo.
 */
export function parseOtpAuthUri(input: string): ParsedOtpAuthUri {
  const trimmed = input.trim();
  if (!trimmed.toLowerCase().startsWith("otpauth://")) {
    return {
      type: "totp",
      label: "",
      issuer: "",
      secret: trimmed.replace(/\s+/g, "").toUpperCase(),
      algorithm: "SHA-1",
      digits: 6,
      period: 30,
    };
  }

  const url = new URL(trimmed);
  if (url.hostname.toLowerCase() !== "totp") {
    throw new Error("Solo se admiten URIs otpauth://totp");
  }
  const secret = url.searchParams.get("secret");
  if (!secret) {
    throw new Error("La URI otpauth no contiene el parametro secret");
  }

  const rawLabel = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const issuerParam = url.searchParams.get("issuer") ?? "";
  const issuerFromLabel = rawLabel.includes(":") ? rawLabel.split(":")[0]! : "";

  return {
    type: "totp",
    label: rawLabel,
    issuer: issuerParam || issuerFromLabel,
    secret: secret.replace(/\s+/g, "").toUpperCase(),
    algorithm: normalizeAlgorithm(url.searchParams.get("algorithm")),
    digits: Number(url.searchParams.get("digits") ?? "6") || 6,
    period: Number(url.searchParams.get("period") ?? "30") || 30,
  };
}
