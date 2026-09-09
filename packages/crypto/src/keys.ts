// Generacion, envoltura, desenvoltura y rotacion de claves simetricas de usuario, elemento y organizacion
import { buildCipherAad, decryptBytes, encryptBytes } from "./aes.js";
import { base64UrlToBytes, getWebCrypto, randomBytes, toArrayBuffer } from "./encoding.js";
import { deriveMasterKeys, KdfParams } from "./kdf.js";
import { zeroize } from "./memory.js";

const AES_KEY_LENGTH_BYTES = 32;

/**
 * Importa 32 bytes brutos como CryptoKey AES-256-GCM (no exportable por defecto).
 */
export async function importSymmetricKey(
  rawKeyBytes: Uint8Array,
  extractable = false,
): Promise<CryptoKey> {
  if (rawKeyBytes.length !== AES_KEY_LENGTH_BYTES) {
    throw new RangeError("La clave simetrica debe tener exactamente 32 bytes (256 bits)");
  }
  return getWebCrypto().subtle.importKey(
    "raw",
    toArrayBuffer(rawKeyBytes),
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"],
  );
}

/**
 * Genera una clave simetrica aleatoria de 256 bits y devuelve tanto su CryptoKey
 * no exportable como su copia cifrada (envuelta) con una clave envolvente.
 */
export async function generateAndWrapSymmetricKey(
  wrappingKey: CryptoKey,
  aad?: Uint8Array,
): Promise<{ key: CryptoKey; wrappedKey: string }> {
  const raw = randomBytes(AES_KEY_LENGTH_BYTES);
  try {
    const key = await importSymmetricKey(raw, false);
    const wrappedKey = await encryptBytes(wrappingKey, raw, aad);
    return { key, wrappedKey };
  } finally {
    zeroize(raw);
  }
}

/**
 * Desenvuelve una clave simetrica previamente cifrada con AES-256-GCM.
 */
export async function unwrapSymmetricKey(
  wrappingKey: CryptoKey,
  wrappedKey: string,
  aad?: Uint8Array,
  extractable = false,
): Promise<CryptoKey> {
  const raw = await decryptBytes(wrappingKey, wrappedKey, aad);
  try {
    return await importSymmetricKey(raw, extractable);
  } finally {
    zeroize(raw);
  }
}

/**
 * Genera la clave de usuario aleatoria (256 bits) y la envuelve con la clave de proteccion.
 */
export async function generateProtectedUserKey(
  protectionKey: CryptoKey,
  userId?: string,
): Promise<{ userKey: CryptoKey; protectedUserKey: string }> {
  const aad = userId ? buildCipherAad({ userId, purpose: "user-key" }) : undefined;
  const { key, wrappedKey } = await generateAndWrapSymmetricKey(protectionKey, aad);
  return { userKey: key, protectedUserKey: wrappedKey };
}

/**
 * Desenvuelve la clave de usuario con la clave de proteccion derivada de la contraseña maestra.
 */
export async function unlockUserKey(
  protectionKey: CryptoKey,
  protectedUserKey: string,
  userId?: string,
): Promise<CryptoKey> {
  const aad = userId ? buildCipherAad({ userId, purpose: "user-key" }) : undefined;
  return unwrapSymmetricKey(protectionKey, protectedUserKey, aad, false);
}

/**
 * Genera y envuelve una clave unica por elemento (cipher) con la clave de usuario o de organizacion.
 */
export async function createCipherKey(
  parentKey: CryptoKey,
  context: { userId?: string; orgId?: string | null; cipherId: string },
): Promise<{ cipherKey: CryptoKey; wrappedCipherKey: string }> {
  const aad = buildCipherAad({ ...context, purpose: "cipher-key" });
  const { key, wrappedKey } = await generateAndWrapSymmetricKey(parentKey, aad);
  return { cipherKey: key, wrappedCipherKey: wrappedKey };
}

/**
 * Desenvuelve la clave de un elemento concreto usando la clave de usuario o de organizacion.
 */
export async function unwrapCipherKey(
  parentKey: CryptoKey,
  wrappedCipherKey: string,
  context: { userId?: string; orgId?: string | null; cipherId: string },
): Promise<CryptoKey> {
  const aad = buildCipherAad({ ...context, purpose: "cipher-key" });
  return unwrapSymmetricKey(parentKey, wrappedCipherKey, aad, false);
}

/**
 * Re-envuelve la clave de un elemento al moverlo (por ejemplo, de personal a organizacion).
 */
export async function rewrapCipherKey(params: {
  sourceParentKey: CryptoKey;
  targetParentKey: CryptoKey;
  wrappedCipherKey: string;
  sourceContext: { userId?: string; orgId?: string | null; cipherId: string };
  targetContext: { userId?: string; orgId?: string | null; cipherId: string };
}): Promise<string> {
  const sourceAad = buildCipherAad({ ...params.sourceContext, purpose: "cipher-key" });
  const targetAad = buildCipherAad({ ...params.targetContext, purpose: "cipher-key" });
  const rawCipherKey = await decryptBytes(
    params.sourceParentKey,
    params.wrappedCipherKey,
    sourceAad,
  );
  try {
    return await encryptBytes(params.targetParentKey, rawCipherKey, targetAad);
  } finally {
    zeroize(rawCipherKey);
  }
}

/**
 * Cambio de contraseña maestra: re-envuelve la clave de usuario sin recifrar ningun elemento.
 */
export async function changeMasterPassword(params: {
  currentMasterPassword: string;
  currentKdfParams: KdfParams;
  newMasterPassword: string;
  newKdfParams: KdfParams;
  protectedUserKey: string;
  userId?: string;
}): Promise<{
  currentAuthHash: string;
  newAuthHash: string;
  newProtectedUserKey: string;
  userKey: CryptoKey;
}> {
  const currentSalt = base64UrlToBytes(params.currentKdfParams.salt);
  const newSalt = base64UrlToBytes(params.newKdfParams.salt);

  const currentMaterial = await deriveMasterKeys(
    params.currentMasterPassword,
    currentSalt,
    params.currentKdfParams,
  );
  const aad = params.userId
    ? buildCipherAad({ userId: params.userId, purpose: "user-key" })
    : undefined;

  const rawUserKey = await decryptBytes(
    currentMaterial.protectionKey,
    params.protectedUserKey,
    aad,
  );

  try {
    const newMaterial = await deriveMasterKeys(
      params.newMasterPassword,
      newSalt,
      params.newKdfParams,
    );
    const newProtectedUserKey = await encryptBytes(
      newMaterial.protectionKey,
      rawUserKey,
      aad,
    );
    const userKey = await importSymmetricKey(rawUserKey, false);

    return {
      currentAuthHash: currentMaterial.authHash,
      newAuthHash: newMaterial.authHash,
      newProtectedUserKey,
      userKey,
    };
  } finally {
    zeroize(rawUserKey);
  }
}

export interface RotatableCipherRecord {
  id: string;
  keyEnc: string;
  dataEnc: string;
}

export interface RotatableFolderRecord {
  id: string;
  nameEnc: string;
}

/**
 * Rotacion completa de la clave de usuario: genera una nueva clave de 256 bits,
 * re-envuelve la clave privada RSA, todas las carpetas y todas las claves de elementos personales.
 */
export async function rotateUserKey(params: {
  protectionKey: CryptoKey;
  currentUserKey: CryptoKey;
  userId: string;
  protectedPrivateKey?: string;
  ciphers: RotatableCipherRecord[];
  folders: RotatableFolderRecord[];
}): Promise<{
  newUserKey: CryptoKey;
  newProtectedUserKey: string;
  newProtectedPrivateKey?: string;
  ciphers: Array<{ id: string; keyEnc: string }>;
  folders: Array<{ id: string; nameEnc: string }>;
}> {
  const { userKey: newUserKey, protectedUserKey: newProtectedUserKey } =
    await generateProtectedUserKey(params.protectionKey, params.userId);

  let newProtectedPrivateKey: string | undefined;
  if (params.protectedPrivateKey) {
    const pkAad = buildCipherAad({ userId: params.userId, purpose: "rsa-private-key" });
    const rawPrivateKey = await decryptBytes(
      params.currentUserKey,
      params.protectedPrivateKey,
      pkAad,
    );
    try {
      newProtectedPrivateKey = await encryptBytes(newUserKey, rawPrivateKey, pkAad);
    } finally {
      zeroize(rawPrivateKey);
    }
  }

  const rotatedCiphers: Array<{ id: string; keyEnc: string }> = [];
  for (const cipher of params.ciphers) {
    const keyEnc = await rewrapCipherKey({
      sourceParentKey: params.currentUserKey,
      targetParentKey: newUserKey,
      wrappedCipherKey: cipher.keyEnc,
      sourceContext: { userId: params.userId, cipherId: cipher.id },
      targetContext: { userId: params.userId, cipherId: cipher.id },
    });
    rotatedCiphers.push({ id: cipher.id, keyEnc });
  }

  const rotatedFolders: Array<{ id: string; nameEnc: string }> = [];
  for (const folder of params.folders) {
    const folderAad = buildCipherAad({
      userId: params.userId,
      cipherId: folder.id,
      purpose: "folder-name",
    });
    const plainName = await decryptBytes(params.currentUserKey, folder.nameEnc, folderAad);
    try {
      const nameEnc = await encryptBytes(newUserKey, plainName, folderAad);
      rotatedFolders.push({ id: folder.id, nameEnc });
    } finally {
      zeroize(plainName);
    }
  }

  return {
    newUserKey,
    newProtectedUserKey,
    newProtectedPrivateKey,
    ciphers: rotatedCiphers,
    folders: rotatedFolders,
  };
}
