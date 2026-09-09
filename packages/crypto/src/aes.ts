// Cifrado autenticado AES-256-GCM con formato versionado v1.<alg>.<iv>.<ct> y soporte AAD
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding.js";

export const CIPHER_VERSION = "v1" as const;
export const CIPHER_ALG_AES_GCM = "aes256gcm" as const;
const IV_LENGTH_BYTES = 12;

export interface ParsedCipherString {
  version: string;
  algorithm: string;
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

/**
 * Construye los datos asociados (AAD) estandarizados para vincular un cifrado
 * a su propietario y elemento, impidiendo el intercambio de blobs en el servidor.
 */
export function buildCipherAad(parts: {
  userId?: string;
  orgId?: string | null;
  cipherId?: string;
  purpose?: string;
}): Uint8Array {
  const segments = [
    `v=${CIPHER_VERSION}`,
    parts.purpose ? `p=${parts.purpose}` : "",
    parts.userId ? `u=${parts.userId}` : "",
    parts.orgId ? `o=${parts.orgId}` : "",
    parts.cipherId ? `c=${parts.cipherId}` : "",
  ].filter(Boolean);
  return utf8ToBytes(segments.join("|"));
}

/**
 * Analiza una cadena cifrada con formato v1.<alg>.<iv>.<ct>.
 */
export function parseCipherString(encoded: string): ParsedCipherString {
  const segments = encoded.split(".");
  if (segments.length !== 4) {
    throw new Error("Formato de cadena cifrada invalido; se esperaban 4 segmentos");
  }
  const [version, algorithm, ivB64, ctB64] = segments as [string, string, string, string];
  if (version !== CIPHER_VERSION) {
    throw new Error(`Version de cifrado no soportada: ${version}`);
  }
  if (algorithm !== CIPHER_ALG_AES_GCM) {
    throw new Error(`Algoritmo de cifrado no soportado: ${algorithm}`);
  }
  const iv = base64UrlToBytes(ivB64);
  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error("Longitud de IV invalida para AES-256-GCM");
  }
  const ciphertext = base64UrlToBytes(ctB64);
  if (ciphertext.length < 16) {
    throw new Error("Texto cifrado demasiado corto para contener etiqueta de autenticacion");
  }
  return { version, algorithm, iv, ciphertext };
}

/**
 * Cifra bytes arbitrarios con AES-256-GCM usando un IV aleatorio de 96 bits y AAD opcional.
 */
export async function encryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array,
  explicitIv?: Uint8Array,
): Promise<string> {
  const iv = explicitIv ?? randomBytes(IV_LENGTH_BYTES);
  if (iv.length !== IV_LENGTH_BYTES) {
    throw new RangeError("El IV para AES-256-GCM debe tener exactamente 12 bytes");
  }
  const algorithm: AesGcmParams = {
    name: "AES-GCM",
    iv: toArrayBuffer(iv),
    tagLength: 128,
  };
  if (aad && aad.length > 0) {
    algorithm.additionalData = toArrayBuffer(aad);
  }
  const encrypted = await getWebCrypto().subtle.encrypt(
    algorithm,
    key,
    toArrayBuffer(plaintext),
  );
  const ctBytes = new Uint8Array(encrypted);
  return `${CIPHER_VERSION}.${CIPHER_ALG_AES_GCM}.${bytesToBase64Url(iv)}.${bytesToBase64Url(ctBytes)}`;
}

/**
 * Descifra una cadena versionada AES-256-GCM verificando integridad y AAD.
 */
export async function decryptBytes(
  key: CryptoKey,
  cipherString: string,
  aad?: Uint8Array,
): Promise<Uint8Array> {
  const parsed = parseCipherString(cipherString);
  const algorithm: AesGcmParams = {
    name: "AES-GCM",
    iv: toArrayBuffer(parsed.iv),
    tagLength: 128,
  };
  if (aad && aad.length > 0) {
    algorithm.additionalData = toArrayBuffer(aad);
  }
  const decrypted = await getWebCrypto().subtle.decrypt(
    algorithm,
    key,
    toArrayBuffer(parsed.ciphertext),
  );
  return new Uint8Array(decrypted);
}

/**
 * Cifra una cadena UTF-8 devolviendo formato versionado.
 */
export async function encryptString(
  key: CryptoKey,
  plaintext: string,
  aad?: Uint8Array,
): Promise<string> {
  return encryptBytes(key, utf8ToBytes(plaintext), aad);
}

/**
 * Descifra una cadena versionada en texto UTF-8.
 */
export async function decryptString(
  key: CryptoKey,
  cipherString: string,
  aad?: Uint8Array,
): Promise<string> {
  const bytes = await decryptBytes(key, cipherString, aad);
  return bytesToUtf8(bytes);
}

/**
 * Cifra un objeto JSON serializable con AES-256-GCM.
 */
export async function encryptJson<T>(
  key: CryptoKey,
  data: T,
  aad?: Uint8Array,
): Promise<string> {
  return encryptString(key, JSON.stringify(data), aad);
}

/**
 * Descifra y parsea un objeto JSON desde una cadena cifrada versionada.
 */
export async function decryptJson<T>(
  key: CryptoKey,
  cipherString: string,
  aad?: Uint8Array,
): Promise<T> {
  const json = await decryptString(key, cipherString, aad);
  return JSON.parse(json) as T;
}
