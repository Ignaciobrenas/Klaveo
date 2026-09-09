// Criptografia asimetrica RSA-OAEP 4096 bits para organizaciones y recuperacion de cuentas
import { buildCipherAad, decryptBytes, encryptBytes } from "./aes.js";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
} from "./encoding.js";
import { importSymmetricKey } from "./keys.js";
import { zeroize } from "./memory.js";

export const RSA_DEFAULT_MODULUS_BITS = 4096;
export const RSA_WRAP_PREFIX = "v1.rsaoaep4096.";

export interface UserRsaKeyPairBundle {
  /** Clave publica codificada en SPKI Base64URL */
  publicKeySpki: string;
  /** Clave privada PKCS8 envuelta con la clave de usuario mediante AES-256-GCM */
  protectedPrivateKey: string;
  /** Referencia CryptoKey privada lista para usar en memoria */
  privateKey: CryptoKey;
  /** Referencia CryptoKey publica lista para usar en memoria */
  publicKey: CryptoKey;
}

/**
 * Genera un par de claves RSA-OAEP (4096 bits por defecto) y envuelve la clave privada
 * con la clave simetrica del usuario.
 */
export async function generateUserRsaKeyPair(
  userKey: CryptoKey,
  userId?: string,
  modulusLength: 2048 | 4096 = RSA_DEFAULT_MODULUS_BITS,
): Promise<UserRsaKeyPairBundle> {
  const subtle = getWebCrypto().subtle;
  const pair = await subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );

  const spkiBuffer = await subtle.exportKey("spki", pair.publicKey);
  const pkcs8Buffer = await subtle.exportKey("pkcs8", pair.privateKey);
  const pkcs8Bytes = new Uint8Array(pkcs8Buffer);

  try {
    const aad = userId
      ? buildCipherAad({ userId, purpose: "rsa-private-key" })
      : undefined;
    const protectedPrivateKey = await encryptBytes(userKey, pkcs8Bytes, aad);
    const nonExtractablePrivate = await subtle.importKey(
      "pkcs8",
      toArrayBuffer(pkcs8Bytes),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"],
    );

    return {
      publicKeySpki: bytesToBase64Url(new Uint8Array(spkiBuffer)),
      protectedPrivateKey,
      privateKey: nonExtractablePrivate,
      publicKey: pair.publicKey,
    };
  } finally {
    zeroize(pkcs8Bytes);
  }
}

/**
 * Importa una clave publica RSA-OAEP desde SPKI codificado en Base64URL.
 */
export async function importRsaPublicKey(publicKeySpki: string): Promise<CryptoKey> {
  const spkiBytes = base64UrlToBytes(publicKeySpki);
  return getWebCrypto().subtle.importKey(
    "spki",
    toArrayBuffer(spkiBytes),
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["encrypt"],
  );
}

/**
 * Desenvuelve la clave privada RSA del usuario utilizando su clave simetrica.
 */
export async function unlockUserPrivateKey(
  userKey: CryptoKey,
  protectedPrivateKey: string,
  userId?: string,
): Promise<CryptoKey> {
  const aad = userId ? buildCipherAad({ userId, purpose: "rsa-private-key" }) : undefined;
  const pkcs8Bytes = await decryptBytes(userKey, protectedPrivateKey, aad);
  try {
    return await getWebCrypto().subtle.importKey(
      "pkcs8",
      toArrayBuffer(pkcs8Bytes),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"],
    );
  } finally {
    zeroize(pkcs8Bytes);
  }
}

/**
 * Genera una clave simetrica de organizacion (256 bits) y la envuelve con la clave publica RSA del propietario.
 */
export async function generateOrganizationKeyForMember(
  memberPublicKeySpki: string,
): Promise<{ orgKey: CryptoKey; wrappedOrgKey: string }> {
  const rawOrgKey = randomBytes(32);
  try {
    const orgKey = await importSymmetricKey(rawOrgKey, false);
    const wrappedOrgKey = await wrapRawKeyForRsaPublicKey(rawOrgKey, memberPublicKeySpki);
    return { orgKey, wrappedOrgKey };
  } finally {
    zeroize(rawOrgKey);
  }
}

/**
 * Envuelve una clave simetrica en bruto (32 bytes) para un destinatario usando su clave publica RSA-OAEP.
 */
export async function wrapRawKeyForRsaPublicKey(
  rawSymmetricKey: Uint8Array,
  recipientPublicKeySpki: string,
): Promise<string> {
  if (rawSymmetricKey.length !== 32) {
    throw new RangeError("La clave a envolver debe medir 32 bytes");
  }
  const publicKey = await importRsaPublicKey(recipientPublicKeySpki);
  const encrypted = await getWebCrypto().subtle.encrypt(
    { name: "RSA-OAEP" },
    publicKey,
    toArrayBuffer(rawSymmetricKey),
  );
  return `${RSA_WRAP_PREFIX}${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

/**
 * Desenvuelve una clave de organizacion con la clave privada RSA del miembro.
 */
export async function unwrapOrganizationKey(
  memberPrivateKey: CryptoKey,
  wrappedOrgKey: string,
  extractable = false,
): Promise<CryptoKey> {
  const raw = await unwrapRawKeyWithRsaPrivateKey(memberPrivateKey, wrappedOrgKey);
  try {
    return await importSymmetricKey(raw, extractable);
  } finally {
    zeroize(raw);
  }
}

/**
 * Descifra los 32 bytes de una clave envuelta con RSA-OAEP usando la clave privada.
 */
export async function unwrapRawKeyWithRsaPrivateKey(
  privateKey: CryptoKey,
  wrappedKey: string,
): Promise<Uint8Array> {
  if (!wrappedKey.startsWith(RSA_WRAP_PREFIX)) {
    throw new Error("Formato de clave envuelta RSA-OAEP invalido");
  }
  const payload = base64UrlToBytes(wrappedKey.slice(RSA_WRAP_PREFIX.length));
  const decrypted = await getWebCrypto().subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    toArrayBuffer(payload),
  );
  return new Uint8Array(decrypted);
}

/**
 * Permite a un administrador re-envolver la clave de organizacion para un miembro nuevo confirmado.
 */
export async function shareOrganizationKeyWithMember(params: {
  adminPrivateKey: CryptoKey;
  adminWrappedOrgKey: string;
  targetMemberPublicKeySpki: string;
}): Promise<string> {
  const rawOrgKey = await unwrapRawKeyWithRsaPrivateKey(
    params.adminPrivateKey,
    params.adminWrappedOrgKey,
  );
  try {
    return await wrapRawKeyForRsaPublicKey(rawOrgKey, params.targetMemberPublicKeySpki);
  } finally {
    zeroize(rawOrgKey);
  }
}
