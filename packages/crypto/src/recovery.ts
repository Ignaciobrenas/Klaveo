// Claves de recuperacion zero-knowledge (256 bits), sellado HMAC de integridad y huellas de clave publica
import { buildCipherAad, decryptBytes, encryptBytes } from "./aes.js";
import {
  base32ToBytes,
  base64UrlToBytes,
  bytesToBase32,
  bytesToBase64Url,
  bytesToHex,
  constantTimeEqual,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding.js";
import { PASSPHRASE_WORDLIST } from "./generator.js";
import { hkdfExpand } from "./kdf.js";
import { importSymmetricKey } from "./keys.js";
import { zeroize } from "./memory.js";

const RECOVERY_PREFIX = "KLAV";
const HKDF_INFO_RECOVERY_WRAP = utf8ToBytes("klaveo-v1-recovery-wrap");

/**
 * Genera una clave de recuperacion zero-knowledge de 256 bits (32 bytes de entropia CSPRNG)
 * codificada en grupos legibles Base32: KLAV-XXXX-XXXX-...
 */
export function generateRecoveryKey(): string {
  const raw = randomBytes(32);
  try {
    const b32 = bytesToBase32(raw); // 52 caracteres Base32
    const groups = b32.match(/.{1,4}/g) ?? [b32];
    return `${RECOVERY_PREFIX}-${groups.join("-")}`;
  } finally {
    zeroize(raw);
  }
}

/**
 * Normaliza y decodifica una clave de recuperacion KLAV-... en sus 32 bytes originales.
 */
export function parseRecoveryKey(formatted: string): Uint8Array {
  const stripped = formatted
    .trim()
    .toUpperCase()
    .replace(/^KLAV-?/, "")
    .replace(/[\s-]+/g, "");
  const bytes = base32ToBytes(stripped);
  if (bytes.length !== 32) {
    zeroize(bytes);
    throw new Error("La clave de recuperacion debe representar exactamente 256 bits (32 bytes)");
  }
  return bytes;
}

/**
 * Deriva una clave envolvente AES-256-GCM desde la clave de recuperacion de 256 bits mediante HKDF-SHA256.
 */
async function deriveRecoveryWrappingKey(
  recoveryKeyFormatted: string,
  userId?: string,
): Promise<CryptoKey> {
  const rawRecovery = parseRecoveryKey(recoveryKeyFormatted);
  const salt = userId ? utf8ToBytes(`klaveo-recovery:${userId}`) : new Uint8Array(32);
  let derived: Uint8Array | null = null;
  try {
    derived = await hkdfExpand(rawRecovery, HKDF_INFO_RECOVERY_WRAP, salt, 32);
    return await importSymmetricKey(derived, false);
  } finally {
    zeroize(rawRecovery, derived);
  }
}

/**
 * Envuelve una copia de la clave de usuario (en bruto o desenvuelta) con una clave de recuperacion de 256 bits.
 */
export async function wrapUserKeyWithRecoveryKey(params: {
  protectionKey: CryptoKey;
  protectedUserKey: string;
  recoveryKey: string;
  userId?: string;
}): Promise<string> {
  const userAad = params.userId
    ? buildCipherAad({ userId: params.userId, purpose: "user-key" })
    : undefined;
  const recoveryAad = buildCipherAad({
    userId: params.userId,
    purpose: "recovery-user-key",
  });

  const rawUserKey = await decryptBytes(params.protectionKey, params.protectedUserKey, userAad);
  try {
    const recoveryWrapKey = await deriveRecoveryWrappingKey(params.recoveryKey, params.userId);
    return await encryptBytes(recoveryWrapKey, rawUserKey, recoveryAad);
  } finally {
    zeroize(rawUserKey);
  }
}

/**
 * Recupera la clave de usuario (CryptoKey no exportable) usando exclusivamente la clave de recuperacion.
 */
export async function unwrapUserKeyWithRecoveryKey(params: {
  recoveryWrappedUserKey: string;
  recoveryKey: string;
  userId?: string;
}): Promise<CryptoKey> {
  const recoveryAad = buildCipherAad({
    userId: params.userId,
    purpose: "recovery-user-key",
  });
  const recoveryWrapKey = await deriveRecoveryWrappingKey(params.recoveryKey, params.userId);
  const rawUserKey = await decryptBytes(
    recoveryWrapKey,
    params.recoveryWrappedUserKey,
    recoveryAad,
  );
  try {
    return await importSymmetricKey(rawUserKey, false);
  } finally {
    zeroize(rawUserKey);
  }
}

/**
 * Calcula un sello HMAC-SHA256 sobre un payload canonico (por ejemplo, la instantanea cifrada local)
 * para detectar manipulacion de metadatos, borrado silencioso o sustitucion de registros.
 */
export async function computeIntegritySeal(
  macKey: CryptoKey,
  canonicalPayload: string,
): Promise<string> {
  const data = utf8ToBytes(canonicalPayload);
  try {
    const sig = await getWebCrypto().subtle.sign("HMAC", macKey, toArrayBuffer(data));
    return `v1.hmacsha256.${bytesToBase64Url(new Uint8Array(sig))}`;
  } finally {
    zeroize(data);
  }
}

/**
 * Verifica un sello HMAC-SHA256 en tiempo constante.
 */
export async function verifyIntegritySeal(
  macKey: CryptoKey,
  canonicalPayload: string,
  expectedSeal: string,
): Promise<boolean> {
  if (!expectedSeal.startsWith("v1.hmacsha256.")) {
    return false;
  }
  const actual = await computeIntegritySeal(macKey, canonicalPayload);
  const aBytes = utf8ToBytes(actual);
  const bBytes = utf8ToBytes(expectedSeal);
  try {
    return constantTimeEqual(aBytes, bBytes);
  } finally {
    zeroize(aBytes, bBytes);
  }
}

/**
 * Calcula una huella criptografica verificable de 5 palabras + hex corto (estilo Signal/Bitwarden)
 * a partir de una clave publica SPKI RSA-OAEP para verificacion fuera de banda contra MITM.
 */
export async function computePublicKeyFingerprint(
  publicKeySpki: string,
  accountHint = "",
): Promise<{ phrase: string; words: string[]; hex: string }> {
  const spkiBytes = base64UrlToBytes(publicKeySpki);
  const hintBytes = utf8ToBytes(accountHint.trim().toLowerCase());
  const combined = new Uint8Array(spkiBytes.length + hintBytes.length);
  combined.set(spkiBytes, 0);
  combined.set(hintBytes, spkiBytes.length);

  const digest = new Uint8Array(
    await getWebCrypto().subtle.digest("SHA-256", toArrayBuffer(combined)),
  );
  const words: string[] = [];
  for (let i = 0; i < 5; i++) {
    const byte = digest[i]!;
    words.push(PASSPHRASE_WORDLIST[byte % PASSPHRASE_WORDLIST.length]!);
  }
  const hex = bytesToHex(digest.subarray(0, 8))
    .toUpperCase()
    .match(/.{1,4}/g)!
    .join("-");

  return {
    phrase: words.join("-"),
    words,
    hex,
  };
}
