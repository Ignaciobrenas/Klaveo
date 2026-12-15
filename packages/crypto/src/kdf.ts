// Derivacion de clave maestra con Argon2id y separacion de propositos con HKDF-SHA256
import { argon2id } from "hash-wasm";
import {
  bytesToBase64Url,
  getWebCrypto,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding.js";
import { zeroize } from "./memory.js";

export interface KdfParams {
  /** Algoritmo KDF soportado actualmente */
  algorithm: "argon2id";
  /** Memoria en KiB (por defecto 65536 = 64 MiB) */
  memoryKiB: number;
  /** Numero de iteraciones (por defecto 3) */
  iterations: number;
  /** Factor de paralelismo (por defecto 4) */
  parallelism: number;
  /** Sal aleatoria codificada en Base64URL (16 bytes) */
  salt: string;
}

/** Parametros recomendados por defecto para cuentas nuevas */
export const DEFAULT_KDF_PARAMS: Omit<KdfParams, "salt"> = {
  algorithm: "argon2id",
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 4,
};

/** Minimos de seguridad exigibles en produccion */
export const MIN_KDF_LIMITS = {
  memoryKiB: 16384,
  iterations: 2,
  parallelism: 1,
} as const;

const HKDF_INFO_AUTH = utf8ToBytes("klaveo-v1-auth");
const HKDF_INFO_ENC = utf8ToBytes("klaveo-v1-enc");
const HKDF_INFO_LOCAL_VERIFIER = utf8ToBytes("klaveo-v1-local-verifier");
const HKDF_INFO_CACHE_MAC = utf8ToBytes("klaveo-v1-cache-mac");
const HKDF_ZERO_SALT = new Uint8Array(32);

/**
 * Genera una sal aleatoria de 16 bytes codificada en Base64URL.
 */
export function generateKdfSalt(): string {
  return bytesToBase64Url(randomBytes(16));
}

/**
 * Crea un conjunto completo de parametros KDF con sal aleatoria nueva.
 */
export function createKdfParams(
  overrides?: Partial<Omit<KdfParams, "algorithm" | "salt">>,
): KdfParams {
  return {
    algorithm: "argon2id",
    memoryKiB: overrides?.memoryKiB ?? DEFAULT_KDF_PARAMS.memoryKiB,
    iterations: overrides?.iterations ?? DEFAULT_KDF_PARAMS.iterations,
    parallelism: overrides?.parallelism ?? DEFAULT_KDF_PARAMS.parallelism,
    salt: generateKdfSalt(),
  };
}

/**
 * Valida que los parametros KDF cumplan los minimos establecidos.
 */
export function validateKdfParams(
  params: KdfParams,
  limits: { memoryKiB: number; iterations: number; parallelism: number } = MIN_KDF_LIMITS,
): void {
  if (params.algorithm !== "argon2id") {
    throw new Error(`Algoritmo KDF no soportado: ${String(params.algorithm)}`);
  }
  if (params.memoryKiB < limits.memoryKiB || params.memoryKiB > 1048576) {
    throw new RangeError(
      `La memoria KDF debe estar entre ${limits.memoryKiB} y 1048576 KiB`,
    );
  }
  if (params.iterations < limits.iterations || params.iterations > 20) {
    throw new RangeError(`Las iteraciones KDF deben estar entre ${limits.iterations} y 20`);
  }
  if (params.parallelism < limits.parallelism || params.parallelism > 16) {
    throw new RangeError(`El paralelismo KDF debe estar entre ${limits.parallelism} y 16`);
  }
  if (!params.salt || params.salt.length < 16) {
    throw new Error("La sal KDF es invalida o demasiado corta");
  }
}

/**
 * Deriva la clave maestra bruta de 32 bytes mediante Argon2id en WASM.
 */
export async function deriveMasterKeyBytes(
  masterPassword: string,
  salt: Uint8Array,
  params: Pick<KdfParams, "memoryKiB" | "iterations" | "parallelism">,
): Promise<Uint8Array> {
  if (salt.length < 8) {
    throw new Error("La sal de Argon2id debe tener al menos 8 bytes");
  }
  const passwordBytes = utf8ToBytes(masterPassword);
  try {
    return await argon2id({
      password: passwordBytes,
      salt,
      parallelism: params.parallelism,
      iterations: params.iterations,
      memorySize: params.memoryKiB,
      hashLength: 32,
      outputType: "binary",
    });
  } finally {
    zeroize(passwordBytes);
  }
}

/**
 * Ejecuta HKDF-SHA256 sobre una clave maestra de entrada para obtener 32 bytes por contexto.
 */
export async function hkdfExpand(
  ikm: Uint8Array,
  info: Uint8Array,
  salt: Uint8Array = HKDF_ZERO_SALT,
  lengthBytes = 32,
): Promise<Uint8Array> {
  const subtle = getWebCrypto().subtle;
  const baseKey = await subtle.importKey("raw", toArrayBuffer(ikm), "HKDF", false, [
    "deriveBits",
  ]);
  const derived = await subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(info),
    },
    baseKey,
    lengthBytes * 8,
  );
  return new Uint8Array(derived);
}

export interface DerivedMasterMaterial {
  /** Hash de autenticacion codificado en Base64URL (unico dato enviado al servidor) */
  authHash: string;
  /** Verificador local independiente (HKDF separado) para desbloqueo offline sin exponer authHash en disco */
  localVerifier: string;
  /** Clave de proteccion AES-256-GCM no exportable para envolver la clave de usuario */
  protectionKey: CryptoKey;
  /** Clave HMAC-SHA256 no exportable para sellado de integridad de cache offline */
  cacheMacKey: CryptoKey;
}

/**
 * Deriva desde la contraseña maestra el hash de autenticacion, el verificador local offline,
 * la clave de proteccion AES-256-GCM y la clave HMAC-SHA256 de integridad.
 * Limpia todos los buffers intermedios antes de retornar.
 */
export async function deriveMasterKeys(
  masterPassword: string,
  salt: Uint8Array,
  params: Pick<KdfParams, "memoryKiB" | "iterations" | "parallelism">,
): Promise<DerivedMasterMaterial> {
  const masterKeyBytes = await deriveMasterKeyBytes(masterPassword, salt, params);
  let authBytes: Uint8Array | null = null;
  let encBytes: Uint8Array | null = null;
  let verifierBytes: Uint8Array | null = null;
  let macBytes: Uint8Array | null = null;

  try {
    authBytes = await hkdfExpand(masterKeyBytes, HKDF_INFO_AUTH);
    encBytes = await hkdfExpand(masterKeyBytes, HKDF_INFO_ENC);
    verifierBytes = await hkdfExpand(masterKeyBytes, HKDF_INFO_LOCAL_VERIFIER);
    macBytes = await hkdfExpand(masterKeyBytes, HKDF_INFO_CACHE_MAC);

    const subtle = getWebCrypto().subtle;
    const protectionKey = await subtle.importKey(
      "raw",
      toArrayBuffer(encBytes),
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );

    const cacheMacKey = await subtle.importKey(
      "raw",
      toArrayBuffer(macBytes),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );

    return {
      authHash: bytesToBase64Url(authBytes),
      localVerifier: bytesToBase64Url(verifierBytes),
      protectionKey,
      cacheMacKey,
    };
  } finally {
    zeroize(masterKeyBytes, authBytes, encBytes, verifierBytes, macBytes);
  }
}
