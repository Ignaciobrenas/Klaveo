// Implementacion de TOTP (RFC 6238) y HOTP (RFC 4226) mediante WebCrypto HMAC
import {
  base32ToBytes,
  bytesToBase32,
  constantTimeEqual,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding.js";
import { zeroize } from "./memory.js";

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
  const isStringSecret = typeof options.secret === "string";
  const secretBytes = isStringSecret ? base32ToBytes(options.secret as string) : (options.secret as Uint8Array);

  let code: string;
  try {
    code = await generateHotp({
      secretBytes,
      counter,
      algorithm,
      digits,
    });
  } finally {
    if (isStringSecret) {
      zeroize(secretBytes);
    }
  }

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

  const cleanTokenBytes = utf8ToBytes(cleanToken);
  let matched = false;
  try {
    for (let step = -windowSteps; step <= windowSteps; step++) {
      const { code } = await generateTotp({
        ...options,
        timestampMs: baseMs + step * period * 1000,
      });
      const codeBytes = utf8ToBytes(code);
      try {
        if (constantTimeEqual(codeBytes, cleanTokenBytes)) {
          matched = true;
        }
      } finally {
        zeroize(codeBytes);
      }
    }
    return matched;
  } finally {
    zeroize(cleanTokenBytes);
  }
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

/**
 * Calcula el codigo TOTP actual junto con el siguiente codigo del proximo intervalo
 * y la fraccion de progreso (0..1) para anillos de cuenta atras.
 */
export async function generateTotpWithNext(options: TotpOptions): Promise<{
  code: string;
  nextCode: string;
  remainingSeconds: number;
  period: number;
  progress: number;
}> {
  const period = options.period ?? 30;
  const nowMs = options.timestampMs ?? Date.now();
  const current = await generateTotp({ ...options, period, timestampMs: nowMs });
  const next = await generateTotp({
    ...options,
    period,
    timestampMs: nowMs + period * 1000,
  });

  return {
    code: current.code,
    nextCode: next.code,
    remainingSeconds: current.remainingSeconds,
    period,
    progress: current.remainingSeconds / period,
  };
}

// ---------------------------------------------------------------------------
// Decodificador ligero Protobuf para URIs otpauth-migration:// (Google Authenticator)
// ---------------------------------------------------------------------------
function readVarint(buf: Uint8Array, pos: number): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let i = pos;
  while (i < buf.length) {
    const byte = buf[i++]!;
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result >>> 0, next: i };
}

function decodeBase64Standard(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const padding = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + "=".repeat(padding));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function parseMigrationOtpParam(chunk: Uint8Array): ParsedOtpAuthUri | null {
  const decoder = new TextDecoder();
  let secretBytes: Uint8Array | null = null;
  let name = "";
  let issuer = "";
  let algorithm: TotpAlgorithm = "SHA-1";
  let digits = 6;
  let i = 0;

  while (i < chunk.length) {
    const tag = readVarint(chunk, i);
    i = tag.next;
    const fieldNumber = tag.value >>> 3;
    const wireType = tag.value & 0x07;

    if (wireType === 2) {
      const len = readVarint(chunk, i);
      i = len.next;
      const slice = chunk.subarray(i, i + len.value);
      i += len.value;
      if (fieldNumber === 1) secretBytes = slice;
      else if (fieldNumber === 2) name = decoder.decode(slice);
      else if (fieldNumber === 3) issuer = decoder.decode(slice);
    } else if (wireType === 0) {
      const val = readVarint(chunk, i);
      i = val.next;
      if (fieldNumber === 4) {
        algorithm = val.value === 2 ? "SHA-256" : val.value === 3 ? "SHA-512" : "SHA-1";
      } else if (fieldNumber === 5) {
        digits = val.value === 2 ? 8 : 6;
      }
    } else {
      break;
    }
  }

  if (!secretBytes || secretBytes.length === 0) return null;
  const cleanIssuer = issuer || (name.includes(":") ? name.split(":")[0]! : "Cuenta 2FA");
  return {
    type: "totp",
    label: name || cleanIssuer,
    issuer: cleanIssuer,
    secret: bytesToBase32(secretBytes),
    algorithm,
    digits,
    period: 30,
  };
}

/**
 * Analiza una URI de migracion por lotes de Google Authenticator (`otpauth-migration://offline?data=...`)
 * o una URI `otpauth://totp/...` individual devolviendo la lista de cuentas TOTP extraidas.
 */
export function parseAnyOtpAuthInput(input: string): ParsedOtpAuthUri[] {
  const trimmed = input.trim();
  if (!trimmed) return [];

  if (trimmed.toLowerCase().startsWith("otpauth-migration://")) {
    const url = new URL(trimmed);
    const dataParam = url.searchParams.get("data");
    if (!dataParam) {
      throw new Error("La URI otpauth-migration no contiene el parametro data");
    }
    const payload = decodeBase64Standard(dataParam);
    const results: ParsedOtpAuthUri[] = [];
    let i = 0;

    while (i < payload.length) {
      const tag = readVarint(payload, i);
      i = tag.next;
      const fieldNumber = tag.value >>> 3;
      const wireType = tag.value & 0x07;

      if (wireType === 2) {
        const len = readVarint(payload, i);
        i = len.next;
        const slice = payload.subarray(i, i + len.value);
        i += len.value;
        if (fieldNumber === 1) {
          const parsed = parseMigrationOtpParam(slice);
          if (parsed) results.push(parsed);
        }
      } else if (wireType === 0) {
        i = readVarint(payload, i).next;
      } else {
        break;
      }
    }
    return results;
  }

  return [parseOtpAuthUri(trimmed)];
}
