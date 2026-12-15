// Cifrado autenticado AES-256-GCM con formato versionado v1 y v2 (padding anti-analisis de longitud), AAD y limpieza de memoria
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding.js";
import { zeroize } from "./memory.js";

export const CIPHER_VERSION = "v1" as const;
export const CIPHER_VERSION_PADDED = "v2" as const;
export const CIPHER_ALG_AES_GCM = "aes256gcm" as const;
export const CIPHER_ALG_AES_GCM_PAD = "aes256gcm-pad" as const;
const IV_LENGTH_BYTES = 12;
const DEFAULT_PAD_BLOCK_SIZE = 64;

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
 * Aplica relleno ISO/IEC 7816-4 alineado a bloques para ocultar la longitud exacta del texto plano
 * y mitigar ataques de analisis de trafico/metadatos de tamano.
 */
export function padPlaintext(
  plaintext: Uint8Array,
  blockSize = DEFAULT_PAD_BLOCK_SIZE,
): Uint8Array {
  if (!Number.isInteger(blockSize) || blockSize < 16 || blockSize > 4096) {
    throw new RangeError("El tamano de bloque de padding debe estar entre 16 y 4096 bytes");
  }
  // Al menos 1 byte de marcador 0x80 + ceros hasta el siguiente multiplo de blockSize
  const remainder = (plaintext.length + 1) % blockSize;
  const padZeroCount = remainder === 0 ? 0 : blockSize - remainder;
  const padded = new Uint8Array(plaintext.length + 1 + padZeroCount);
  padded.set(plaintext, 0);
  padded[plaintext.length] = 0x80;
  return padded;
}

/**
 * Elimina el relleno ISO/IEC 7816-4 verificando el marcador 0x80 al final del buffer.
 */
export function unpadPlaintext(padded: Uint8Array): Uint8Array {
  if (padded.length === 0) {
    throw new Error("Buffer con padding vacio o corrupto");
  }
  let idx = padded.length - 1;
  while (idx >= 0 && padded[idx] === 0x00) {
    idx--;
  }
  if (idx < 0 || padded[idx] !== 0x80) {
    throw new Error("Marcador de padding ISO 7816-4 invalido");
  }
  return padded.slice(0, idx);
}

/**
 * Analiza una cadena cifrada con formato v1.aes256gcm.<iv>.<ct> o v2.aes256gcm-pad.<iv>.<ct>.
 */
export function parseCipherString(encoded: string): ParsedCipherString {
  const segments = encoded.split(".");
  if (segments.length !== 4) {
    throw new Error("Formato de cadena cifrada invalido; se esperaban 4 segmentos");
  }
  const [version, algorithm, ivB64, ctB64] = segments as [string, string, string, string];
  const isV1 = version === CIPHER_VERSION && algorithm === CIPHER_ALG_AES_GCM;
  const isV2 = version === CIPHER_VERSION_PADDED && algorithm === CIPHER_ALG_AES_GCM_PAD;
  if (!isV1 && !isV2) {
    throw new Error(`Version o algoritmo de cifrado no soportado: ${version}.${algorithm}`);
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
 * Cifra bytes arbitrarios con AES-256-GCM usando padding ISO 7816-4 (v2) para ocultar
 * la longitud exacta del secreto (anti-analisis de longitud).
 */
export async function encryptBytesPadded(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array,
  blockSize = DEFAULT_PAD_BLOCK_SIZE,
  explicitIv?: Uint8Array,
): Promise<string> {
  const iv = explicitIv ?? randomBytes(IV_LENGTH_BYTES);
  if (iv.length !== IV_LENGTH_BYTES) {
    throw new RangeError("El IV para AES-256-GCM debe tener exactamente 12 bytes");
  }
  const padded = padPlaintext(plaintext, blockSize);
  try {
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
      toArrayBuffer(padded),
    );
    const ctBytes = new Uint8Array(encrypted);
    return `${CIPHER_VERSION_PADDED}.${CIPHER_ALG_AES_GCM_PAD}.${bytesToBase64Url(iv)}.${bytesToBase64Url(ctBytes)}`;
  } finally {
    zeroize(padded);
  }
}

/**
 * Descifra una cadena versionada AES-256-GCM (v1 o v2 con padding) verificando integridad y AAD.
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
  const raw = new Uint8Array(decrypted);
  if (parsed.version === CIPHER_VERSION_PADDED) {
    try {
      return unpadPlaintext(raw);
    } finally {
      zeroize(raw);
    }
  }
  return raw;
}

/**
 * Cifra una cadena UTF-8 devolviendo formato versionado y limpiando el buffer intermedio.
 */
export async function encryptString(
  key: CryptoKey,
  plaintext: string,
  aad?: Uint8Array,
): Promise<string> {
  const bytes = utf8ToBytes(plaintext);
  try {
    return await encryptBytes(key, bytes, aad);
  } finally {
    zeroize(bytes);
  }
}

/**
 * Cifra una cadena UTF-8 con formato v2 con padding anti-analisis de longitud.
 */
export async function encryptStringPadded(
  key: CryptoKey,
  plaintext: string,
  aad?: Uint8Array,
  blockSize = DEFAULT_PAD_BLOCK_SIZE,
): Promise<string> {
  const bytes = utf8ToBytes(plaintext);
  try {
    return await encryptBytesPadded(key, bytes, aad, blockSize);
  } finally {
    zeroize(bytes);
  }
}

/**
 * Descifra una cadena versionada (v1 o v2) en texto UTF-8 y limpia el buffer intermedio.
 */
export async function decryptString(
  key: CryptoKey,
  cipherString: string,
  aad?: Uint8Array,
): Promise<string> {
  const bytes = await decryptBytes(key, cipherString, aad);
  try {
    return bytesToUtf8(bytes);
  } finally {
    zeroize(bytes);
  }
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
 * Cifra un objeto JSON con padding ISO 7816-4 (v2) para ocultar el tamano exacto de credenciales y notas.
 */
export async function encryptJsonPadded<T>(
  key: CryptoKey,
  data: T,
  aad?: Uint8Array,
  blockSize = DEFAULT_PAD_BLOCK_SIZE,
): Promise<string> {
  return encryptStringPadded(key, JSON.stringify(data), aad, blockSize);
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
