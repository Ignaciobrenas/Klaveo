// Repositorio de datos de Klaveo (soporta memoria para pruebas rapidas y persistencia cifrada local en desarrollo)
import crypto from "node:crypto";
import fs from "node:fs";
import {
  type CipherType,
  type CollectionPermission,
  type OrgMemberStatus,
  type OrgPolicies,
  type OrgRole,
  type SsoConfig,
  orgPoliciesSchema,
} from "@klaveo/shared";

export interface UserEntity {
  id: string;
  email: string;
  name: string | null;
  authHash: string;
  kdfParams: {
    algorithm: "argon2id";
    memoryKiB: number;
    iterations: number;
    parallelism: number;
    salt: string;
  };
  protectedUserKey: string;
  publicKey: string;
  protectedPrivateKey: string;
  emailVerified: boolean;
  emailVerifyToken: string;
  failedLoginAttempts: number;
  lockedUntil: number | null;
  createdAt: string;
}

export interface DeviceEntity {
  id: string;
  userId: string;
  name: string;
  type: string;
  lastIp: string;
  lastSeenAt: string;
  revokedAt: string | null;
}

export interface SessionEntity {
  id: string;
  deviceId: string;
  userId: string;
  refreshHash: string;
  expiresAt: number;
  replacedBy: string | null;
  revokedAt: string | null;
}

export interface TwoFactorEntity {
  id: string;
  userId: string;
  type: "totp" | "webauthn" | "recovery";
  secretEnc: string;
  enabledAt: string | null;
}

export interface FolderEntity {
  id: string;
  userId: string;
  nameEnc: string;
  revision: number;
  updatedAt: string;
}

export interface CipherEntity {
  id: string;
  userId: string | null;
  orgId: string | null;
  folderId: string | null;
  collectionIds: string[];
  type: CipherType;
  keyEnc: string;
  dataEnc: string;
  favorite: boolean;
  deletedAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentEntity {
  id: string;
  cipherId: string;
  fileNameEnc: string;
  size: number;
  keyEnc: string;
  contentBase64: string;
  createdAt: string;
}

export interface OrganizationEntity {
  id: string;
  name: string;
  billingEmail: string;
  policies: OrgPolicies;
  createdAt: string;
}

export interface OrgMemberEntity {
  id: string;
  orgId: string;
  userId: string | null;
  email: string;
  role: OrgRole;
  status: OrgMemberStatus;
  orgKeyEnc: string | null;
  recoveryEnrolled: boolean;
  recoveryKeyEnc: string | null;
  createdAt: string;
}

export interface CollectionEntity {
  id: string;
  orgId: string;
  nameEnc: string;
  memberPermissions: Record<string, CollectionPermission>;
  createdAt: string;
}

export interface GroupEntity {
  id: string;
  orgId: string;
  name: string;
  externalId: string | null;
  memberIds: string[];
  collectionPermissions: Record<string, CollectionPermission>;
  createdAt: string;
}

export interface SendEntity {
  id: string;
  userId: string;
  type: "text" | "file";
  dataEnc: string;
  passwordHash: string | null;
  expiresAt: string;
  maxAccess: number;
  accessCount: number;
  createdAt: string;
}

export interface EmergencyAccessEntity {
  id: string;
  grantorId: string;
  granteeId: string | null;
  granteeEmail: string;
  waitDays: number;
  status: "invited" | "accepted" | "confirmed" | "recovery_initiated" | "recovery_approved" | "revoked";
  keyEnc: string | null;
  requestedAt: string | null;
  createdAt: string;
}

export interface AuditEventEntity {
  id: string;
  orgId: string | null;
  actorId: string | null;
  actorEmail: string | null;
  type: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ip: string;
  device: string;
  createdAt: string;
}

export interface ScimTokenEntity {
  id: string;
  orgId: string;
  name: string;
  tokenHash: string;
  lastUsedAt: string | null;
  createdAt: string;
}

/**
 * Almacen de estado en memoria compatible con el modelo relacional de 20 tablas de Klaveo.
 * Utilizado directamente en pruebas automatizadas y modo demostracion sin dependencias externas.
 */
export class KlaveoDataStore {
  public users = new Map<string, UserEntity>();
  public usersByEmail = new Map<string, string>();
  public devices = new Map<string, DeviceEntity>();
  public sessions = new Map<string, SessionEntity>();
  public sessionsByRefreshHash = new Map<string, string>();
  public twoFactor = new Map<string, TwoFactorEntity[]>();
  public folders = new Map<string, FolderEntity>();
  public ciphers = new Map<string, CipherEntity>();
  public attachments = new Map<string, AttachmentEntity>();
  public organizations = new Map<string, OrganizationEntity>();
  public orgMembers = new Map<string, OrgMemberEntity>();
  public collections = new Map<string, CollectionEntity>();
  public groups = new Map<string, GroupEntity>();
  public sends = new Map<string, SendEntity>();
  public emergencyAccess = new Map<string, EmergencyAccessEntity>();
  public events: AuditEventEntity[] = [];
  public ssoConfigs = new Map<string, SsoConfig>();
  public scimTokens = new Map<string, ScimTokenEntity>();
  public idempotencyCache = new Map<string, { statusCode: number; body: unknown }>();
  private revisionCounter = 1;

  public nextRevision(): number {
    this.revisionCounter += 1;
    return this.revisionCounter;
  }

  public newId(): string {
    return crypto.randomUUID();
  }

  public findUserByEmail(email: string): UserEntity | undefined {
    const id = this.usersByEmail.get(email.trim().toLowerCase());
    return id ? this.users.get(id) : undefined;
  }

  public getUserMemberships(userId: string): OrgMemberEntity[] {
    return Array.from(this.orgMembers.values()).filter(
      (m) => m.userId === userId && m.status !== "revoked",
    );
  }

  public getOrgMembership(orgId: string, userId: string): OrgMemberEntity | undefined {
    return Array.from(this.orgMembers.values()).find(
      (m) => m.orgId === orgId && m.userId === userId && m.status !== "revoked",
    );
  }

  /**
   * Comprueba si un usuario cumple las politicas combinadas de sus organizaciones confirmadas.
   */
  public getEffectiveUserPolicies(userId: string): OrgPolicies {
    const base = orgPoliciesSchema.parse({});
    const confirmedOrgs = this.getUserMemberships(userId).filter((m) => m.status === "confirmed");
    for (const member of confirmedOrgs) {
      const org = this.organizations.get(member.orgId);
      if (!org) continue;
      const p = org.policies;
      base.masterPasswordMinLength = Math.max(base.masterPasswordMinLength, p.masterPasswordMinLength);
      base.masterPasswordRequireComplex = base.masterPasswordRequireComplex || p.masterPasswordRequireComplex;
      base.requireTwoFactor = base.requireTwoFactor || p.requireTwoFactor;
      if (p.maxVaultTimeoutMinutes !== null) {
        base.maxVaultTimeoutMinutes =
          base.maxVaultTimeoutMinutes === null
            ? p.maxVaultTimeoutMinutes
            : Math.min(base.maxVaultTimeoutMinutes, p.maxVaultTimeoutMinutes);
      }
      base.disableExport = base.disableExport || p.disableExport;
      base.disablePersonalVault = base.disablePersonalVault || p.disablePersonalVault;
      base.generatorMinLength = Math.max(base.generatorMinLength, p.generatorMinLength);
      base.generatorRequireSymbols = base.generatorRequireSymbols || p.generatorRequireSymbols;
      base.disableSends = base.disableSends || p.disableSends;
      base.requireSso = base.requireSso || p.requireSso;
      base.minKdfMemoryKiB = Math.max(base.minKdfMemoryKiB, p.minKdfMemoryKiB);
      base.minKdfIterations = Math.max(base.minKdfIterations, p.minKdfIterations);
    }
    return base;
  }

  /**
   * Registra un evento auditable en la linea temporal de la organizacion o cuenta.
   */
  public recordEvent(input: {
    orgId?: string | null;
    actorId?: string | null;
    actorEmail?: string | null;
    type: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
    ip?: string;
    device?: string;
  }): AuditEventEntity {
    const evt: AuditEventEntity = {
      id: this.newId(),
      orgId: input.orgId ?? null,
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      type: input.type,
      targetId: input.targetId ?? null,
      metadata: input.metadata ?? {},
      ip: input.ip ?? "127.0.0.1",
      device: input.device ?? "web",
      createdAt: new Date().toISOString(),
    };
    this.events.unshift(evt);
    return evt;
  }

  /**
   * Serializa el estado cifrado en formato JSON para persistencia local o en PostgreSQL.
   */
  public toSnapshotJson(): string {
    const snapshot = {
      revisionCounter: this.revisionCounter,
      users: Array.from(this.users.entries()),
      usersByEmail: Array.from(this.usersByEmail.entries()),
      devices: Array.from(this.devices.entries()),
      sessions: Array.from(this.sessions.entries()),
      sessionsByRefreshHash: Array.from(this.sessionsByRefreshHash.entries()),
      twoFactor: Array.from(this.twoFactor.entries()),
      folders: Array.from(this.folders.entries()),
      ciphers: Array.from(this.ciphers.entries()),
      attachments: Array.from(this.attachments.entries()),
      organizations: Array.from(this.organizations.entries()),
      orgMembers: Array.from(this.orgMembers.entries()),
      collections: Array.from(this.collections.entries()),
      groups: Array.from(this.groups.entries()),
      sends: Array.from(this.sends.entries()),
      emergencyAccess: Array.from(this.emergencyAccess.entries()),
      events: this.events,
      ssoConfigs: Array.from(this.ssoConfigs.entries()),
      scimTokens: Array.from(this.scimTokens.entries()),
    };
    return JSON.stringify(snapshot);
  }

  /**
   * Restaura el estado cifrado desde una cadena JSON previamente serializada.
   */
  public loadSnapshotJson(jsonText: string): void {
    const raw = JSON.parse(jsonText) as Record<string, unknown>;
    if (typeof raw["revisionCounter"] === "number") this.revisionCounter = raw["revisionCounter"];
    if (Array.isArray(raw["users"])) this.users = new Map(raw["users"] as [string, UserEntity][]);
    if (Array.isArray(raw["usersByEmail"])) this.usersByEmail = new Map(raw["usersByEmail"] as [string, string][]);
    if (Array.isArray(raw["devices"])) this.devices = new Map(raw["devices"] as [string, DeviceEntity][]);
    if (Array.isArray(raw["sessions"])) this.sessions = new Map(raw["sessions"] as [string, SessionEntity][]);
    if (Array.isArray(raw["sessionsByRefreshHash"]))
      this.sessionsByRefreshHash = new Map(raw["sessionsByRefreshHash"] as [string, string][]);
    if (Array.isArray(raw["twoFactor"])) this.twoFactor = new Map(raw["twoFactor"] as [string, TwoFactorEntity[]][]);
    if (Array.isArray(raw["folders"])) this.folders = new Map(raw["folders"] as [string, FolderEntity][]);
    if (Array.isArray(raw["ciphers"])) this.ciphers = new Map(raw["ciphers"] as [string, CipherEntity][]);
    if (Array.isArray(raw["attachments"])) this.attachments = new Map(raw["attachments"] as [string, AttachmentEntity][]);
    if (Array.isArray(raw["organizations"])) this.organizations = new Map(raw["organizations"] as [string, OrganizationEntity][]);
    if (Array.isArray(raw["orgMembers"])) this.orgMembers = new Map(raw["orgMembers"] as [string, OrgMemberEntity][]);
    if (Array.isArray(raw["collections"])) this.collections = new Map(raw["collections"] as [string, CollectionEntity][]);
    if (Array.isArray(raw["groups"])) this.groups = new Map(raw["groups"] as [string, GroupEntity][]);
    if (Array.isArray(raw["sends"])) this.sends = new Map(raw["sends"] as [string, SendEntity][]);
    if (Array.isArray(raw["emergencyAccess"]))
      this.emergencyAccess = new Map(raw["emergencyAccess"] as [string, EmergencyAccessEntity][]);
    if (Array.isArray(raw["events"])) this.events = raw["events"] as AuditEventEntity[];
    if (Array.isArray(raw["ssoConfigs"])) this.ssoConfigs = new Map(raw["ssoConfigs"] as [string, SsoConfig][]);
    if (Array.isArray(raw["scimTokens"])) this.scimTokens = new Map(raw["scimTokens"] as [string, ScimTokenEntity][]);
  }

  /**
   * Guarda una instantanea del estado cifrado en disco para desarrollo local sin PostgreSQL.
   */
  public saveToDisk(filePath: string): void {
    try {
      fs.writeFileSync(filePath, this.toSnapshotJson(), "utf8");
    } catch {
      // Ignorar errores de escritura en disco en entornos de solo lectura
    }
  }

  /**
   * Restaura el estado cifrado desde disco si existe el archivo de persistencia local.
   */
  public loadFromDisk(filePath: string): void {
    if (!fs.existsSync(filePath)) return;
    try {
      this.loadSnapshotJson(fs.readFileSync(filePath, "utf8"));
    } catch {
      // Si el archivo local esta danado, iniciar limpio
    }
  }
}
