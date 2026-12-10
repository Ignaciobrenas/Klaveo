// Esquemas Zod de contrato para autenticacion, boveda, organizaciones, politicas, SSO, SCIM y extension
import { z } from "zod";

// ---------------------------------------------------------------------------
// Parametros KDF y autenticacion
// ---------------------------------------------------------------------------
export const kdfParamsSchema = z.object({
  algorithm: z.literal("argon2id"),
  memoryKiB: z.number().int().min(16384).max(1048576),
  iterations: z.number().int().min(2).max(20),
  parallelism: z.number().int().min(1).max(16),
  salt: z.string().min(16).max(128),
});

export const preloginRequestSchema = z.object({
  email: z.string().trim().email().max(254),
});

export const preloginResponseSchema = z.object({
  kdfParams: kdfParamsSchema,
  ssoEnforced: z.boolean().default(false),
  ssoProvider: z.enum(["oidc", "saml"]).nullable().default(null),
  orgId: z.string().nullable().default(null),
});

export const registerRequestSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(1).max(120).optional(),
  authHash: z.string().min(32).max(256),
  kdfParams: kdfParamsSchema,
  protectedUserKey: z.string().min(20),
  publicKey: z.string().min(64),
  protectedPrivateKey: z.string().min(20),
  deviceName: z.string().trim().min(1).max(120).default("Navegador web"),
  deviceType: z.enum(["web", "extension_chrome", "extension_firefox", "extension_edge", "cli"]).default("web"),
});

export const loginRequestSchema = z.object({
  email: z.string().trim().email().max(254),
  authHash: z.string().min(32).max(256),
  deviceName: z.string().trim().min(1).max(120).default("Navegador web"),
  deviceType: z.enum(["web", "extension_chrome", "extension_firefox", "extension_edge", "cli"]).default("web"),
  twoFactorMethod: z.enum(["totp", "webauthn", "recovery"]).optional(),
  twoFactorCode: z.string().trim().min(6).max(64).optional(),
});

export const authTokensResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string().optional(),
  expiresInSeconds: z.number().int().positive(),
  user: z.object({
    id: z.string(),
    email: z.string().email(),
    name: z.string().nullable(),
    emailVerified: z.boolean(),
    kdfParams: kdfParamsSchema,
    protectedUserKey: z.string(),
    publicKey: z.string(),
    protectedPrivateKey: z.string(),
    twoFactorEnabled: z.boolean(),
  }),
});

export const changePasswordRequestSchema = z.object({
  currentAuthHash: z.string().min(32).max(256),
  newAuthHash: z.string().min(32).max(256),
  newKdfParams: kdfParamsSchema,
  newProtectedUserKey: z.string().min(20),
});

export const rotateKeyRequestSchema = z.object({
  currentAuthHash: z.string().min(32).max(256),
  newProtectedUserKey: z.string().min(20),
  newProtectedPrivateKey: z.string().min(20).optional(),
  ciphers: z.array(z.object({ id: z.string(), keyEnc: z.string() })),
  folders: z.array(z.object({ id: z.string(), nameEnc: z.string() })),
});

// ---------------------------------------------------------------------------
// Estructura descifrada de elementos de boveda (solo existe en cliente)
// ---------------------------------------------------------------------------
export const uriMatchModeSchema = z.enum([
  "domain",
  "host",
  "starts_with",
  "exact",
  "regex",
  "never",
]);

export type UriMatchMode = z.infer<typeof uriMatchModeSchema>;

export const cipherUriSchema = z.object({
  uri: z.string().min(1).max(2048),
  match: uriMatchModeSchema.default("domain"),
});

export const customFieldSchema = z.object({
  name: z.string().min(1).max(120),
  value: z.string().max(4096),
  type: z.enum(["text", "hidden", "boolean"]).default("text"),
});

export const cipherTypeSchema = z.enum(["login", "card", "identity", "note"]);
export type CipherType = z.infer<typeof cipherTypeSchema>;

export const decryptedCipherDataSchema = z.object({
  name: z.string().min(1).max(200),
  notes: z.string().max(10000).default(""),
  customFields: z.array(customFieldSchema).default([]),
  login: z
    .object({
      username: z.string().max(512).default(""),
      password: z.string().max(1024).default(""),
      totpSecret: z.string().max(512).optional(),
      uris: z.array(cipherUriSchema).default([]),
      passwordUpdatedAt: z.string().optional(),
      passwordHistory: z
        .array(
          z.object({
            password: z.string(),
            changedAt: z.string(),
          }),
        )
        .optional(),
    })
    .optional(),
  card: z
    .object({
      cardholderName: z.string().max(200).default(""),
      brand: z.string().max(64).default(""),
      number: z.string().max(32).default(""),
      expMonth: z.string().max(2).default(""),
      expYear: z.string().max(4).default(""),
      code: z.string().max(6).default(""),
    })
    .optional(),
  identity: z
    .object({
      title: z.string().max(32).default(""),
      firstName: z.string().max(120).default(""),
      lastName: z.string().max(120).default(""),
      company: z.string().max(160).default(""),
      email: z.string().max(254).default(""),
      phone: z.string().max(40).default(""),
      address1: z.string().max(240).default(""),
      city: z.string().max(120).default(""),
      postalCode: z.string().max(32).default(""),
      country: z.string().max(120).default(""),
      taxId: z.string().max(64).default(""),
    })
    .optional(),
});

export type DecryptedCipherData = z.infer<typeof decryptedCipherDataSchema>;

// Cuenta del autenticador 2FA interno (independiente o enlazada a un acceso de la boveda)
export const authenticatorAccountSchema = z.object({
  id: z.string(),
  issuer: z.string().min(1).max(120),
  accountName: z.string().max(200).default(""),
  secret: z.string().min(8).max(512),
  algorithm: z.enum(["SHA-1", "SHA-256", "SHA-512"]).default("SHA-1"),
  digits: z.union([z.literal(6), z.literal(8)]).default(6),
  period: z.number().int().min(15).max(120).default(30),
  pinned: z.boolean().default(false),
  linkedCipherId: z.string().nullable().default(null),
  createdAt: z.string(),
});

export type AuthenticatorAccount = z.infer<typeof authenticatorAccountSchema>;

// ---------------------------------------------------------------------------
// Payloads cifrados de la API de boveda
// ---------------------------------------------------------------------------
export const createCipherRequestSchema = z.object({
  id: z.string().uuid().optional(),
  orgId: z.string().uuid().nullable().optional(),
  collectionIds: z.array(z.string().uuid()).default([]),
  folderId: z.string().uuid().nullable().optional(),
  type: cipherTypeSchema,
  keyEnc: z.string().min(20),
  dataEnc: z.string().min(20),
  favorite: z.boolean().default(false),
});

export const updateCipherRequestSchema = z.object({
  type: cipherTypeSchema.optional(),
  keyEnc: z.string().min(20).optional(),
  dataEnc: z.string().min(20),
  favorite: z.boolean().optional(),
  folderId: z.string().uuid().nullable().optional(),
  collectionIds: z.array(z.string().uuid()).optional(),
  expectedRevision: z.number().int().positive().optional(),
});

export const folderRequestSchema = z.object({
  nameEnc: z.string().min(20),
});

export const createSendRequestSchema = z.object({
  type: z.enum(["text", "file"]),
  dataEnc: z.string().min(20),
  expiresAt: z.string().datetime(),
  maxAccess: z.number().int().min(1).max(1000).default(5),
  passwordHash: z.string().min(16).max(256).optional(),
});

// ---------------------------------------------------------------------------
// Organizaciones, roles, colecciones y politicas empresariales
// ---------------------------------------------------------------------------
export const orgRoleSchema = z.enum(["owner", "admin", "manager", "member", "auditor"]);
export type OrgRole = z.infer<typeof orgRoleSchema>;

export const orgMemberStatusSchema = z.enum(["invited", "accepted", "confirmed", "revoked"]);
export type OrgMemberStatus = z.infer<typeof orgMemberStatusSchema>;

export const collectionPermissionSchema = z.enum(["view", "view_hidden", "edit", "manage"]);
export type CollectionPermission = z.infer<typeof collectionPermissionSchema>;

export const orgPoliciesSchema = z.object({
  masterPasswordMinLength: z.number().int().min(8).max(64).default(12),
  masterPasswordRequireComplex: z.boolean().default(true),
  requireTwoFactor: z.boolean().default(false),
  maxVaultTimeoutMinutes: z.number().int().min(1).max(1440).nullable().default(null),
  disableExport: z.boolean().default(false),
  disablePersonalVault: z.boolean().default(false),
  generatorMinLength: z.number().int().min(8).max(64).default(16),
  generatorRequireSymbols: z.boolean().default(true),
  disableSends: z.boolean().default(false),
  requireSso: z.boolean().default(false),
  minKdfMemoryKiB: z.number().int().min(16384).max(1048576).default(65536),
  minKdfIterations: z.number().int().min(2).max(20).default(3),
  eventRetentionDays: z.number().int().min(30).max(3650).default(365),
  siemWebhookUrl: z.string().url().nullable().default(null),
  siemWebhookSecret: z.string().min(16).max(256).nullable().default(null),
});

export type OrgPolicies = z.infer<typeof orgPoliciesSchema>;

export const createOrgRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  billingEmail: z.string().trim().email().max(254),
  orgKeyEnc: z.string().min(20),
  defaultCollectionNameEnc: z.string().min(20).optional(),
});

export const inviteMemberRequestSchema = z.object({
  email: z.string().trim().email().max(254),
  role: orgRoleSchema.default("member"),
  collectionAccess: z
    .array(
      z.object({
        collectionId: z.string().uuid(),
        permission: collectionPermissionSchema,
      }),
    )
    .default([]),
});

export const confirmMemberRequestSchema = z.object({
  orgKeyEnc: z.string().min(20),
});

export const ssoConfigSchema = z.object({
  protocol: z.enum(["oidc", "saml"]),
  enabled: z.boolean().default(false),
  verifiedDomains: z.array(z.string().min(3).max(253)).default([]),
  oidcIssuerUrl: z.string().url().optional(),
  oidcClientId: z.string().min(1).optional(),
  oidcClientSecret: z.string().optional(),
  samlEntryPoint: z.string().url().optional(),
  samlEntityId: z.string().min(1).optional(),
  samlCertificatePem: z.string().optional(),
});

export type SsoConfig = z.infer<typeof ssoConfigSchema>;

// ---------------------------------------------------------------------------
// Opciones configurables de la extension (seccion 7.4) con versionado
// ---------------------------------------------------------------------------
export const extensionSettingsSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  serverUrl: z.string().url().default("https://vault.klaveo.local"),
  lockTimeoutMinutes: z.union([
    z.literal(1),
    z.literal(5),
    z.literal(15),
    z.literal(60),
    z.literal(-1), // Al cerrar navegador
    z.literal(0),  // Nunca
  ]).default(15),
  timeoutAction: z.enum(["lock", "logout"]).default("lock"),
  lockOnSystemSuspend: z.boolean().default(true),
  clipboardClearSeconds: z.union([
    z.literal(10),
    z.literal(20),
    z.literal(30),
    z.literal(60),
    z.literal(0),
  ]).default(30),
  autofillOnPageLoad: z.boolean().default(false),
  defaultUriMatch: uriMatchModeSchema.default("domain"),
  showInlineFieldMenu: z.boolean().default(true),
  offerSaveAndUpdate: z.boolean().default(true),
  copyTotpAfterAutofill: z.boolean().default(true),
  shortcuts: z
    .object({
      openPalette: z.string().default("Ctrl+K"),
      copyUsername: z.string().default("Ctrl+Shift+U"),
      copyPassword: z.string().default("Ctrl+Shift+P"),
      lockVault: z.string().default("Ctrl+L"),
    })
    .default({}),
  generator: z
    .object({
      mode: z.enum(["password", "passphrase"]).default("password"),
      length: z.number().int().min(8).max(128).default(20),
      uppercase: z.boolean().default(true),
      lowercase: z.boolean().default(true),
      digits: z.boolean().default(true),
      symbols: z.boolean().default(true),
      excludeAmbiguous: z.boolean().default(false),
      minDigits: z.number().int().min(0).max(10).default(2),
      minSymbols: z.number().int().min(0).max(10).default(2),
      words: z.number().int().min(3).max(12).default(5),
      separator: z.string().max(4).default("-"),
      capitalize: z.boolean().default(true),
      includeNumber: z.boolean().default(true),
    })
    .default({}),
  pinUnlockEnabled: z.boolean().default(false),
  securityKeyUnlockEnabled: z.boolean().default(false),
  theme: z.enum(["dark", "light", "system"]).default("dark"),
  locale: z.enum(["es", "ca", "en"]).default("es"),
  showSiteIcons: z.boolean().default(true),
});

export type ExtensionSettings = z.infer<typeof extensionSettingsSchema>;

/**
 * Migra y normaliza cualquier objeto de ajustes de extension hacia la version vigente.
 */
export function migrateExtensionSettings(raw: unknown): ExtensionSettings {
  const input = typeof raw === "object" && raw !== null ? raw : {};
  return extensionSettingsSchema.parse({
    ...input,
    schemaVersion: 1,
  });
}
