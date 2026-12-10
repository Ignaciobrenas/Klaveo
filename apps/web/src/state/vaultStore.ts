// Estado criptografico y cache cifrada sin conexion de la boveda del cliente web
import {
  base64UrlToBytes,
  buildCipherAad,
  createCipherKey,
  createKdfParams,
  decryptJson,
  deriveMasterKeys,
  encryptJson,
  generateProtectedUserKey,
  generateUserRsaKeyPair,
  type KdfParams,
  unlockUserKey,
  unwrapCipherKey,
  VaultKeySession,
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
  version: 1;
  userId: string;
  email: string;
  name: string;
  kdfParams: KdfParams;
  authHashCheck: string;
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
  public policies: OrgPolicies = orgPoliciesSchema.parse({});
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
    const kdfParams = createKdfParams({ memoryKiB: 32768, iterations: 3, parallelism: 2 });
    const saltBytes = base64UrlToBytes(kdfParams.salt);
    const { authHash, protectionKey } = await deriveMasterKeys(
      params.masterPassword,
      saltBytes,
      kdfParams,
    );

    const userId = crypto.randomUUID();
    const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey, userId);
    const rsa = await generateUserRsaKeyPair(userKey, userId, 2048);

    // Intentar registro contra la API; si no esta levantada, operar en modo local cifrado
    let finalUserId: string = userId;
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

    this.session.unlock({ userKey, privateKey: rsa.privateKey });

    // Crear carpetas iniciales y elementos de ejemplo cifrados de extremo a extremo
    const defaultFolders: VaultFolder[] = [
      { id: crypto.randomUUID(), name: "Personal" },
      { id: crypto.randomUUID(), name: "Infraestructura" },
    ];
    const starterCiphers: VaultCipher[] = [
      {
        id: crypto.randomUUID(),
        type: "login",
        folderId: defaultFolders[1]!.id,
        orgId: null,
        favorite: true,
        deletedAt: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
        data: {
          name: "GitHub",
          notes: "Cuenta corporativa principal de repositorios.",
          customFields: [{ name: "Entorno", value: "Produccion", type: "text" }],
          login: {
            username: params.email.toLowerCase(),
            password: "Abeto#Esmeralda9-Bosque!",
            totpSecret: "JBSWY3DPEHPK3PXP",
            uris: [{ uri: "https://github.com", match: "domain" }],
          },
        },
      },
      {
        id: crypto.randomUUID(),
        type: "login",
        folderId: defaultFolders[1]!.id,
        orgId: null,
        favorite: false,
        deletedAt: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
        data: {
          name: "AWS Consola",
          notes: "Acceso IAM de administracion en region eu-west-1.",
          customFields: [],
          login: {
            username: "admin@empresa.es",
            password: "Pino!Cuarzo48-Selva26",
            uris: [{ uri: "https://console.aws.amazon.com", match: "domain" }],
          },
        },
      },
      {
        id: crypto.randomUUID(),
        type: "note",
        folderId: defaultFolders[0]!.id,
        orgId: null,
        favorite: false,
        deletedAt: null,
        revision: 1,
        updatedAt: new Date().toISOString(),
        data: {
          name: "Codigos de respaldo VPN",
          notes: "WireGuard EU-Central\nClave publica gateway: wg_92a8c1f0...",
          customFields: [],
        },
      },
    ];

    const starterAuthenticator: AuthenticatorAccount[] = [
      {
        id: crypto.randomUUID(),
        issuer: "Cloudflare",
        accountName: params.email.toLowerCase(),
        secret: "NB2HI4DTHIXS653XO4XGM33O",
        algorithm: "SHA-1",
        digits: 6,
        period: 30,
        pinned: true,
        linkedCipherId: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        issuer: "Google Workspace",
        accountName: params.email.toLowerCase(),
        secret: "JBSWY3DPEHPK3PXQ",
        algorithm: "SHA-1",
        digits: 6,
        period: 30,
        pinned: false,
        linkedCipherId: null,
        createdAt: new Date().toISOString(),
      },
    ];

    await this.persistEncryptedCache(authHash, defaultFolders, starterCiphers, starterAuthenticator);
    return {
      folders: defaultFolders,
      ciphers: starterCiphers,
      authenticatorAccounts: starterAuthenticator,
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
      const { authHash, protectionKey } = await deriveMasterKeys(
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
      this.session.unlock({ userKey });
      this.offlineMode = false;

      const synced = await this.sdk.sync();
      this.policies = synced.policies;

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

      await this.persistEncryptedCache(authHash, folders, ciphers, []);
      return { folders, ciphers, authenticatorAccounts: [] };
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

    const { authHash, protectionKey } = await deriveMasterKeys(
      params.masterPassword,
      base64UrlToBytes(cached.kdfParams.salt),
      cached.kdfParams,
    );
    if (authHash !== cached.authHashCheck) {
      throw new Error("La contraseña maestra no es correcta.");
    }

    const userKey = await unlockUserKey(protectionKey, cached.protectedUserKey, cached.userId);
    this.session.unlock({ userKey });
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
      const nameEnc = await encryptJson(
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
      const dataEnc = await encryptJson(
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
      const dataEnc = await encryptJson(
        userKey,
        acc,
        buildCipherAad({ userId, cipherId: acc.id, purpose: "totp-account" }),
      );
      encAuthAccounts.push({ id: acc.id, dataEnc });
    }

    saveEncryptedCache({
      version: 1,
      userId,
      email: this.currentUser.email,
      name: this.currentUser.name,
      kdfParams: this.currentUser.kdfParams,
      authHashCheck,
      protectedUserKey: this.currentUser.protectedUserKey,
      publicKey: this.currentUser.publicKey,
      protectedPrivateKey: this.currentUser.protectedPrivateKey,
      folders: encFolders,
      ciphers: encCiphers,
      authenticatorAccounts: encAuthAccounts,
    });
  }

  public lock(): void {
    this.session.lock();
  }
}
