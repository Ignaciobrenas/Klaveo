// Estado criptografico y cache cifrada sin conexion de la boveda del cliente web
import {
  base64UrlToBytes,
  buildCipherAad,
  bytesToBase64Url,
  computeIntegritySeal,
  constantTimeEqual,
  createCipherKey,
  createKdfParams,
  decryptJson,
  deriveMasterKeys,
  encryptJsonPadded,
  generateProtectedUserKey,
  generateRecoveryKey,
  generateUserRsaKeyPair,
  importSymmetricKey,
  type KdfParams,
  randomBytes,
  RSA_DEFAULT_MODULUS_BITS,
  unlockUserKey,
  unwrapCipherKey,
  utf8ToBytes,
  VaultKeySession,
  verifyIntegritySeal,
  wrapUserKeyWithRecoveryKey,
  zeroize,
} from "@klaveo/crypto";
import { KlaveoClient } from "@klaveo/sdk";
import type {
  AuthenticatorAccount,
  CipherType,
  DecryptedCipherData,
  OrgPolicies,
} from "@klaveo/shared";
import { orgPoliciesSchema } from "@klaveo/shared";

export interface VaultFolder {
  id: string;
  name: string;
}

export interface VaultCipher {
  id: string;
  type: CipherType;
  folderId: string | null;
  orgId: string | null;
  favorite: boolean;
  deletedAt: string | null;
  revision: number;
  updatedAt: string;
  data: DecryptedCipherData;
}

export interface EncryptedLocalVaultRecord {
  version: 1 | 2;
  userId: string;
  email: string;
  name: string;
  kdfParams: KdfParams;
  /** Verificador local derivado via HKDF separado (nunca se almacena el authHash de servidor en v2) */
  localVerifier?: string;
  /** Campo heredado v1 mantenido solo para compatibilidad de lectura */
  authHashCheck?: string;
  /** Sello HMAC-SHA256 sobre la estructura canonica para detectar manipulacion de metadatos */
  integritySeal?: string;
  protectedUserKey: string;
  publicKey: string;
  protectedPrivateKey: string;
  folders: Array<{ id: string; nameEnc: string }>;
  ciphers: Array<{
    id: string;
    type: CipherType;
    folderId: string | null;
    orgId: string | null;
    favorite: boolean;
    deletedAt: string | null;
    revision: number;
    updatedAt: string;
    keyEnc: string;
    dataEnc: string;
  }>;
  authenticatorAccounts?: Array<{ id: string; dataEnc: string }>;
}

function canonicalizeCacheForSeal(record: Omit<EncryptedLocalVaultRecord, "integritySeal">): string {
  return JSON.stringify({
    version: record.version,
    userId: record.userId,
    email: record.email,
    kdfParams: record.kdfParams,
    localVerifier: record.localVerifier ?? "",
    protectedUserKey: record.protectedUserKey,
    publicKey: record.publicKey,
    protectedPrivateKey: record.protectedPrivateKey,
    folders: record.folders,
    ciphers: record.ciphers,
    authenticatorAccounts: record.authenticatorAccounts ?? [],
  });
}

const OFFLINE_CACHE_KEY = "klaveo-encrypted-vault-v1";

/**
 * Lee el contenedor cifrado almacenado en localStorage para desbloqueo y modo lectura sin conexion.
 */
export function loadEncryptedCache(): EncryptedLocalVaultRecord | null {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as EncryptedLocalVaultRecord;
  } catch {
    return null;
  }
}

export function saveEncryptedCache(record: EncryptedLocalVaultRecord): void {
  try {
    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(record));
  } catch {
    // Ignorar cuotas llenas en modo privado
  }
}

export function clearEncryptedCache(): void {
  try {
    localStorage.removeItem(OFFLINE_CACHE_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

/**
 * Motor zero-knowledge del cliente web: cifra y descifra localmente todos los elementos
 * y sincroniza opcionalmente con la API cuando el servidor esta accesible.
 */
export class ClientVaultEngine {
  public readonly session = new VaultKeySession();
  public readonly sdk: KlaveoClient;
  public offlineMode = false;
  public cacheIntegrityVerified = false;
  public policies: OrgPolicies = orgPoliciesSchema.parse({});
  private lastLocalVerifier = "";
  public currentUser: {
    id: string;
    email: string;
    name: string;
    kdfParams: KdfParams;
    protectedUserKey: string;
    publicKey: string;
    protectedPrivateKey: string;
    twoFactorEnabled: boolean;
  } | null = null;

  constructor(apiBaseUrl = "/api") {
    this.sdk = new KlaveoClient({ baseUrl: apiBaseUrl });
  }

  /**
   * Registra una cuenta nueva derivando claves con Argon2id y generando RSA-OAEP en el navegador.
   */
  public async register(params: {
    email: string;
    name: string;
    masterPassword: string;
  }): Promise<{
    folders: VaultFolder[];
    ciphers: VaultCipher[];
    authenticatorAccounts: AuthenticatorAccount[];
  }> {
    const kdfParams = createKdfParams();
    const saltBytes = base64UrlToBytes(kdfParams.salt);
    const { authHash, localVerifier, protectionKey, cacheMacKey } = await deriveMasterKeys(
      params.masterPassword,
      saltBytes,
      kdfParams,
    );

    const localUserId = crypto.randomUUID();
    const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey);
    const rsa = await generateUserRsaKeyPair(userKey, undefined, RSA_DEFAULT_MODULUS_BITS);

    // Intentar registro contra la API; si no esta levantada, operar en modo local cifrado
    let finalUserId: string = localUserId;
    try {
      const apiRes = await this.sdk.register({
        email: params.email,
        name: params.name,
        authHash,
        kdfParams,
        protectedUserKey,
        publicKey: rsa.publicKeySpki,
        protectedPrivateKey: rsa.protectedPrivateKey,
        deviceName: "Cliente web Klaveo",
        deviceType: "web",
      });
      finalUserId = apiRes.user.id;
      this.offlineMode = false;
    } catch {
      this.offlineMode = true;
    }

    this.currentUser = {
      id: finalUserId,
      email: params.email.toLowerCase(),
      name: params.name,
      kdfParams,
      protectedUserKey,
      publicKey: rsa.publicKeySpki,
      protectedPrivateKey: rsa.protectedPrivateKey,
      twoFactorEnabled: false,
    };

    this.lastLocalVerifier = localVerifier;
    this.cacheIntegrityVerified = true;
    this.session.unlock({ userKey, privateKey: rsa.privateKey, cacheMacKey });

    // Boveda inicialmente vacia sin datos ficticios ni de demostracion
    const emptyFolders: VaultFolder[] = [];
    const emptyCiphers: VaultCipher[] = [];
    const emptyAuthenticator: AuthenticatorAccount[] = [];

    await this.persistEncryptedCache(localVerifier, emptyFolders, emptyCiphers, emptyAuthenticator);
    return {
      folders: emptyFolders,
      ciphers: emptyCiphers,
      authenticatorAccounts: emptyAuthenticator,
    };
  }

  /**
   * Inicia sesion o desbloquea la boveda cifrada verificando la contraseña maestra en cliente.
   */
  public async loginOrUnlock(params: {
    email: string;
    masterPassword: string;
    twoFactorCode?: string;
    twoFactorMethod?: "totp" | "webauthn" | "recovery";
  }): Promise<{
    folders: VaultFolder[];
    ciphers: VaultCipher[];
    authenticatorAccounts: AuthenticatorAccount[];
  }> {
    const cached = loadEncryptedCache();

    // 1. Intentar autenticacion remota contra API si esta disponible
    try {
      const pre = await this.sdk.prelogin(params.email);
      const { authHash, localVerifier, protectionKey, cacheMacKey } = await deriveMasterKeys(
        params.masterPassword,
        base64UrlToBytes(pre.kdfParams.salt),
        pre.kdfParams,
      );
      const res = await this.sdk.login({
        email: params.email,
        authHash,
        twoFactorCode: params.twoFactorCode,
        twoFactorMethod: params.twoFactorMethod,
        deviceName: "Cliente web Klaveo",
        deviceType: "web",
      });
      const userKey = await unlockUserKey(
        protectionKey,
        res.user.protectedUserKey,
        res.user.id,
      ).catch(() => unlockUserKey(protectionKey, res.user.protectedUserKey));

      this.currentUser = {
        id: res.user.id,
        email: res.user.email,
        name: res.user.name ?? res.user.email.split("@")[0]!,
        kdfParams: res.user.kdfParams,
        protectedUserKey: res.user.protectedUserKey,
        publicKey: res.user.publicKey,
        protectedPrivateKey: res.user.protectedPrivateKey,
        twoFactorEnabled: res.user.twoFactorEnabled,
      };
      this.lastLocalVerifier = localVerifier;
      this.cacheIntegrityVerified = true;
      this.session.unlock({ userKey, cacheMacKey });
      this.offlineMode = false;

      const synced = await this.sdk.sync();
      this.policies = synced.policies;
      if (this.currentUser && typeof synced.profile.twoFactorEnabled === "boolean") {
        this.currentUser.twoFactorEnabled = synced.profile.twoFactorEnabled;
      }

      const folders: VaultFolder[] = [];
      for (const f of synced.folders) {
        const name = await decryptJson<{ name: string }>(
          userKey,
          f.nameEnc,
          buildCipherAad({ userId: res.user.id, cipherId: f.id, purpose: "folder-name" }),
        )
          .then((r) => r.name)
          .catch(() => "Carpeta");
        folders.push({ id: f.id, name });
      }

      const ciphers: VaultCipher[] = [];
      for (const c of synced.ciphers) {
        try {
          const itemKey = await unwrapCipherKey(userKey, c.keyEnc, {
            userId: res.user.id,
            cipherId: c.id,
          });
          const data = await decryptJson<DecryptedCipherData>(
            itemKey,
            c.dataEnc,
            buildCipherAad({ userId: res.user.id, cipherId: c.id, purpose: "cipher-data" }),
          );
          ciphers.push({
            id: c.id,
            type: c.type,
            folderId: c.folderId,
            orgId: c.orgId,
            favorite: c.favorite,
            deletedAt: c.deletedAt,
            revision: c.revision,
            updatedAt: c.updatedAt,
            data,
          });
        } catch {
          // Omitir elementos cuya clave de organizacion aun no esta cargada
        }
      }

      const localAuthAccounts: AuthenticatorAccount[] = [];
      if (cached && cached.userId === res.user.id) {
        for (const a of cached.authenticatorAccounts ?? []) {
          try {
            const decrypted = await decryptJson<AuthenticatorAccount>(
              userKey,
              a.dataEnc,
              buildCipherAad({ userId: res.user.id, cipherId: a.id, purpose: "totp-account" }),
            );
            localAuthAccounts.push(decrypted);
          } catch {
            // Ignorar entradas no descifrables
          }
        }
      }

      await this.persistEncryptedCache(localVerifier, folders, ciphers, localAuthAccounts);
      return { folders, ciphers, authenticatorAccounts: localAuthAccounts };
    } catch (apiErr) {
      // Si el error es una respuesta explicita 401/423 de la API, propagarlo sin fallback
      if (
        typeof apiErr === "object" &&
        apiErr !== null &&
        "statusCode" in apiErr &&
        Number((apiErr as { statusCode: number }).statusCode) < 500
      ) {
        throw apiErr;
      }
    }

    // 2. Desbloqueo offline sobre cache local cifrada con AES-256-GCM
    if (!cached || cached.email.toLowerCase() !== params.email.toLowerCase()) {
      throw new Error("No se encontro cuenta local ni conexion con el servidor. Crea una cuenta nueva.");
    }

    const { authHash, localVerifier, protectionKey, cacheMacKey } = await deriveMasterKeys(
      params.masterPassword,
      base64UrlToBytes(cached.kdfParams.salt),
      cached.kdfParams,
    );
    const expectedVerifier = cached.localVerifier ?? cached.authHashCheck ?? "";
    const candidateVerifier = cached.localVerifier ? localVerifier : authHash;
    const expectedBytes = utf8ToBytes(expectedVerifier);
    const candidateBytes = utf8ToBytes(candidateVerifier);
    const verifierMatch = constantTimeEqual(expectedBytes, candidateBytes);
    zeroize(expectedBytes, candidateBytes);
    if (!verifierMatch) {
      throw new Error("La contraseña maestra no es correcta.");
    }

    // Verificar sello HMAC-SHA256 anti-manipulacion cuando existe en la cache v2
    if (cached.integritySeal) {
      const { integritySeal, ...rest } = cached;
      const sealValid = await verifyIntegritySeal(
        cacheMacKey,
        canonicalizeCacheForSeal(rest),
        integritySeal,
      );
      if (!sealValid) {
        throw new Error(
          "Integridad de la bóveda local comprometida (sello HMAC-SHA256 inválido).",
        );
      }
      this.cacheIntegrityVerified = true;
    } else {
      this.cacheIntegrityVerified = false;
    }

    const userKey = await unlockUserKey(
      protectionKey,
      cached.protectedUserKey,
      cached.userId,
    ).catch(() => unlockUserKey(protectionKey, cached.protectedUserKey));
    this.lastLocalVerifier = localVerifier;
    this.session.unlock({ userKey, cacheMacKey });
    this.offlineMode = true;
    this.currentUser = {
      id: cached.userId,
      email: cached.email,
      name: cached.name,
      kdfParams: cached.kdfParams,
      protectedUserKey: cached.protectedUserKey,
      publicKey: cached.publicKey,
      protectedPrivateKey: cached.protectedPrivateKey,
      twoFactorEnabled: false,
    };

    const folders: VaultFolder[] = [];
    for (const f of cached.folders) {
      const obj = await decryptJson<{ name: string }>(
        userKey,
        f.nameEnc,
        buildCipherAad({ userId: cached.userId, cipherId: f.id, purpose: "folder-name" }),
      );
      folders.push({ id: f.id, name: obj.name });
    }

    const ciphers: VaultCipher[] = [];
    for (const c of cached.ciphers) {
      const itemKey = await unwrapCipherKey(userKey, c.keyEnc, {
        userId: cached.userId,
        cipherId: c.id,
      });
      const data = await decryptJson<DecryptedCipherData>(
        itemKey,
        c.dataEnc,
        buildCipherAad({ userId: cached.userId, cipherId: c.id, purpose: "cipher-data" }),
      );
      ciphers.push({
        id: c.id,
        type: c.type,
        folderId: c.folderId,
        orgId: c.orgId,
        favorite: c.favorite,
        deletedAt: c.deletedAt,
        revision: c.revision,
        updatedAt: c.updatedAt,
        data,
      });
    }

    const authenticatorAccounts: AuthenticatorAccount[] = [];
    for (const a of cached.authenticatorAccounts ?? []) {
      try {
        const decrypted = await decryptJson<AuthenticatorAccount>(
          userKey,
          a.dataEnc,
          buildCipherAad({ userId: cached.userId, cipherId: a.id, purpose: "totp-account" }),
        );
        authenticatorAccounts.push(decrypted);
      } catch {
        // Ignorar entradas corruptas
      }
    }

    return { folders, ciphers, authenticatorAccounts };
  }

  /**
   * Cifra carpetas y elementos con AES-256-GCM y guarda la instantanea cifrada localmente.
   */
  public async persistEncryptedCache(
    authHashCheck: string,
    folders: VaultFolder[],
    ciphers: VaultCipher[],
    authenticatorAccounts: AuthenticatorAccount[] = [],
  ): Promise<void> {
    if (!this.currentUser || !this.session.isUnlocked()) return;
    const userKey = this.session.requireUserKey();
    const userId = this.currentUser.id;

    const encFolders = [];
    for (const f of folders) {
      const nameEnc = await encryptJsonPadded(
        userKey,
        { name: f.name },
        buildCipherAad({ userId, cipherId: f.id, purpose: "folder-name" }),
      );
      encFolders.push({ id: f.id, nameEnc });
    }

    const encCiphers = [];
    for (const c of ciphers) {
      const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
        userId,
        cipherId: c.id,
      });
      const dataEnc = await encryptJsonPadded(
        cipherKey,
        c.data,
        buildCipherAad({ userId, cipherId: c.id, purpose: "cipher-data" }),
      );
      encCiphers.push({
        id: c.id,
        type: c.type,
        folderId: c.folderId,
        orgId: c.orgId,
        favorite: c.favorite,
        deletedAt: c.deletedAt,
        revision: c.revision,
        updatedAt: c.updatedAt,
        keyEnc: wrappedCipherKey,
        dataEnc,
      });
    }

    const encAuthAccounts = [];
    for (const acc of authenticatorAccounts) {
      const dataEnc = await encryptJsonPadded(
        userKey,
        acc,
        buildCipherAad({ userId, cipherId: acc.id, purpose: "totp-account" }),
      );
      encAuthAccounts.push({ id: acc.id, dataEnc });
    }

    const verifierToStore = this.lastLocalVerifier || authHashCheck;
    const baseRecord: Omit<EncryptedLocalVaultRecord, "integritySeal"> = {
      version: 2,
      userId,
      email: this.currentUser.email,
      name: this.currentUser.name,
      kdfParams: this.currentUser.kdfParams,
      localVerifier: verifierToStore,
      protectedUserKey: this.currentUser.protectedUserKey,
      publicKey: this.currentUser.publicKey,
      protectedPrivateKey: this.currentUser.protectedPrivateKey,
      folders: encFolders,
      ciphers: encCiphers,
      authenticatorAccounts: encAuthAccounts,
    };

    const macKey = this.session.getCacheMacKey();
    const integritySeal = macKey
      ? await computeIntegritySeal(macKey, canonicalizeCacheForSeal(baseRecord))
      : undefined;
    this.cacheIntegrityVerified = Boolean(integritySeal);

    saveEncryptedCache({
      ...baseRecord,
      integritySeal,
    });
  }

  /**
   * Cifra y sincroniza una carpeta nueva contra la API cuando hay sesion remota activa.
   */
  public async syncCreateFolder(folder: VaultFolder): Promise<VaultFolder> {
    if (this.offlineMode || !this.currentUser || !this.session.isUnlocked()) return folder;
    try {
      const userKey = this.session.requireUserKey();
      const nameEnc = await encryptJsonPadded(
        userKey,
        { name: folder.name },
        buildCipherAad({ userId: this.currentUser.id, cipherId: folder.id, purpose: "folder-name" }),
      );
      const created = await this.sdk.createFolder(nameEnc);
      return { id: created.id, name: folder.name };
    } catch {
      return folder;
    }
  }

  /**
   * Cifra y guarda un elemento (creacion o actualizacion) contra la API.
   */
  public async syncSaveCipher(cipher: VaultCipher, isNew: boolean): Promise<void> {
    if (this.offlineMode || !this.currentUser || !this.session.isUnlocked()) return;
    try {
      const userKey = this.session.requireUserKey();
      const userId = this.currentUser.id;
      const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
        userId,
        cipherId: cipher.id,
      });
      const dataEnc = await encryptJsonPadded(
        cipherKey,
        cipher.data,
        buildCipherAad({ userId, cipherId: cipher.id, purpose: "cipher-data" }),
      );

      if (isNew) {
        await this.sdk.createCipher({
          id: cipher.id,
          type: cipher.type,
          folderId: cipher.folderId,
          orgId: cipher.orgId,
          favorite: cipher.favorite,
          keyEnc: wrappedCipherKey,
          dataEnc,
        });
      } else {
        await this.sdk.updateCipher(cipher.id, {
          keyEnc: wrappedCipherKey,
          dataEnc,
          favorite: cipher.favorite,
          folderId: cipher.folderId,
        });
      }
    } catch {
      // Mantener copia cifrada local si la API no responde temporalmente
    }
  }

  public async syncTrashCipher(id: string): Promise<void> {
    if (this.offlineMode || !this.currentUser) return;
    try {
      await this.sdk.deleteCipher(id, false);
    } catch {
      // Ignorar fallo transitorio de red
    }
  }

  public async syncRestoreCipher(id: string): Promise<void> {
    if (this.offlineMode || !this.currentUser) return;
    try {
      await this.sdk.restoreCipher(id);
    } catch {
      // Ignorar fallo transitorio de red
    }
  }

  public async syncDeleteCipherPermanent(id: string): Promise<void> {
    if (this.offlineMode || !this.currentUser) return;
    try {
      await this.sdk.deleteCipher(id, true);
    } catch {
      // Ignorar fallo transitorio de red
    }
  }

  /**
   * Descarga y descifra el estado mas reciente de la boveda desde la API remota.
   */
  public async syncFromServer(
    authHashCheck: string,
    authenticatorAccounts: AuthenticatorAccount[],
  ): Promise<{ folders: VaultFolder[]; ciphers: VaultCipher[] } | null> {
    if (this.offlineMode || !this.currentUser || !this.session.isUnlocked()) return null;
    try {
      const userKey = this.session.requireUserKey();
      const userId = this.currentUser.id;
      const synced = await this.sdk.sync();
      this.policies = synced.policies;
      if (this.currentUser && typeof synced.profile.twoFactorEnabled === "boolean") {
        this.currentUser.twoFactorEnabled = synced.profile.twoFactorEnabled;
      }

      const folders: VaultFolder[] = [];
      for (const f of synced.folders) {
        const name = await decryptJson<{ name: string }>(
          userKey,
          f.nameEnc,
          buildCipherAad({ userId, cipherId: f.id, purpose: "folder-name" }),
        )
          .then((r) => r.name)
          .catch(() => "Carpeta");
        folders.push({ id: f.id, name });
      }

      const ciphers: VaultCipher[] = [];
      for (const c of synced.ciphers) {
        try {
          const itemKey = await unwrapCipherKey(userKey, c.keyEnc, { userId, cipherId: c.id });
          const data = await decryptJson<DecryptedCipherData>(
            itemKey,
            c.dataEnc,
            buildCipherAad({ userId, cipherId: c.id, purpose: "cipher-data" }),
          );
          ciphers.push({
            id: c.id,
            type: c.type,
            folderId: c.folderId,
            orgId: c.orgId,
            favorite: c.favorite,
            deletedAt: c.deletedAt,
            revision: c.revision,
            updatedAt: c.updatedAt,
            data,
          });
        } catch {
          // Omitir elementos cuya clave pertenezca a otra organizacion
        }
      }

      await this.persistEncryptedCache(authHashCheck, folders, ciphers, authenticatorAccounts);
      return { folders, ciphers };
    } catch {
      return null;
    }
  }

  /**
   * Crea un envio efimero cifrado con una clave aleatoria de 256 bits colocada solo en el fragmento URL.
   */
  public async createEncryptedSend(params: {
    title: string;
    secretText: string;
    hours: number;
    maxAccess: number;
  }): Promise<{ id: string; title: string; url: string; expiresAt: string; maxAccess: number }> {
    const rawKey = randomBytes(32);
    let keyFragment = "";
    let dataEnc = "";
    const expiresAt = new Date(Date.now() + params.hours * 3600_000).toISOString();
    try {
      const sendKey = await importSymmetricKey(rawKey, false);
      keyFragment = bytesToBase64Url(rawKey);
      dataEnc = await encryptJsonPadded(
        sendKey,
        {
          title: params.title,
          secretText: params.secretText,
        },
        buildCipherAad({ purpose: "klaveo-send-v1" }),
      );
    } finally {
      zeroize(rawKey);
    }

    let id: string = crypto.randomUUID();
    if (!this.offlineMode) {
      try {
        const res = await this.sdk.createSend({
          type: "text",
          dataEnc,
          expiresAt,
          maxAccess: params.maxAccess,
        });
        id = res.id;
      } catch {
        // Fallback local si la API no esta disponible
      }
    }

    return {
      id,
      title: params.title,
      url: `${window.location.origin}/send/${id}#${keyFragment}`,
      expiresAt,
      maxAccess: params.maxAccess,
    };
  }

  /**
   * Genera una clave de recuperacion zero-knowledge de 256 bits y envuelve la clave de usuario con ella.
   */
  public async generateRecoveryKit(masterPassword: string): Promise<{
    recoveryKey: string;
    recoveryWrappedUserKey: string;
  }> {
    const user = this.currentUser;
    if (!user) {
      throw new Error("No hay una cuenta activa para generar el kit de recuperación.");
    }
    const { protectionKey } = await deriveMasterKeys(
      masterPassword,
      base64UrlToBytes(user.kdfParams.salt),
      user.kdfParams,
    );
    const recoveryKey = generateRecoveryKey();
    const recoveryWrappedUserKey = await wrapUserKeyWithRecoveryKey({
      protectionKey,
      protectedUserKey: user.protectedUserKey,
      recoveryKey,
      userId: user.id,
    }).catch(() =>
      wrapUserKeyWithRecoveryKey({
        protectionKey,
        protectedUserKey: user.protectedUserKey,
        recoveryKey,
      }),
    );
    return { recoveryKey, recoveryWrappedUserKey };
  }

  public lock(): void {
    this.session.lock();
    this.lastLocalVerifier = "";
  }
}
