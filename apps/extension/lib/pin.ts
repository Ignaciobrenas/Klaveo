// Envoltura criptografica de clave de usuario mediante PIN (PBKDF2-SHA256 + AES-256-GCM + limite de intentos)
import {
  base64UrlToBytes,
  bytesToBase64Url,
  randomBytes,
  utf8ToBytes,
  zeroize,
} from "@klaveo/crypto";

export const PIN_MAX_ATTEMPTS = 5;
const PIN_PBKDF2_ITERATIONS = 250_000;

export interface EncryptedPinRecord {
  version: 1;
  userId: string;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  iterations: number;
  failedAttempts: number;
}

async function derivePinWrappingKey(
  pin: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const pinBytes = utf8ToBytes(pin);
  try {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      pinBytes.buffer as ArrayBuffer,
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: salt.buffer as ArrayBuffer,
        iterations,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    zeroize(pinBytes);
  }
}

function buildPinAad(userId: string): Uint8Array {
  return utf8ToBytes(`klaveo:pin-unlock:v1:${userId}`);
}

/**
 * Valida que el PIN tenga al menos 4 caracteres y como maximo 32.
 */
export function validatePinFormat(pin: string): boolean {
  const clean = pin.trim();
  return clean.length >= 4 && clean.length <= 32;
}

/**
 * Envuelve los bytes crudos de userKey con una clave derivada del PIN mediante PBKDF2 + AES-256-GCM.
 */
export async function wrapUserKeyWithPin(
  userId: string,
  pin: string,
  rawUserKey: Uint8Array,
): Promise<EncryptedPinRecord> {
  if (!validatePinFormat(pin)) {
    throw new Error("El PIN debe tener entre 4 y 32 caracteres.");
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wrappingKey = await derivePinWrappingKey(pin.trim(), salt, PIN_PBKDF2_ITERATIONS);
  const aad = buildPinAad(userId);

  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv.buffer as ArrayBuffer,
      additionalData: aad.buffer as ArrayBuffer,
    },
    wrappingKey,
    rawUserKey.buffer as ArrayBuffer,
  );

  return {
    version: 1,
    userId,
    saltB64: bytesToBase64Url(salt),
    ivB64: bytesToBase64Url(iv),
    ciphertextB64: bytesToBase64Url(new Uint8Array(encrypted)),
    iterations: PIN_PBKDF2_ITERATIONS,
    failedAttempts: 0,
  };
}

/**
 * Intenta desenvolver la userKey a partir del PIN. Lanza error si el PIN es incorrecto o AAD no coincide.
 */
export async function unwrapUserKeyWithPin(
  record: EncryptedPinRecord,
  pin: string,
): Promise<Uint8Array> {
  const salt = base64UrlToBytes(record.saltB64);
  const iv = base64UrlToBytes(record.ivB64);
  const ciphertext = base64UrlToBytes(record.ciphertextB64);
  const wrappingKey = await derivePinWrappingKey(pin.trim(), salt, record.iterations);
  const aad = buildPinAad(record.userId);

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv.buffer as ArrayBuffer,
      additionalData: aad.buffer as ArrayBuffer,
    },
    wrappingKey,
    ciphertext.buffer as ArrayBuffer,
  );

  return new Uint8Array(decrypted);
}
