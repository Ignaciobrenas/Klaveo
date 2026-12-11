// Cliente SDK tipado para Klaveo API v1 con refresco automatico de token e idempotencia
import type {
  ApiErrorResponse,
  CipherType,
  CollectionPermission,
  ErrorCodeType,
  OrgPolicies,
  OrgRole,
  SsoConfig,
} from "@klaveo/shared";

export class KlaveoApiError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCodeType | "NETWORK_ERROR";
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ErrorCodeType | "NETWORK_ERROR",
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "KlaveoApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface KlaveoClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  onTokensUpdated?: (tokens: { accessToken: string; refreshToken?: string }) => void;
}

export interface SyncPayload {
  revision: number;
  profile: {
    id: string;
    email: string;
    name: string | null;
    protectedUserKey: string;
    publicKey: string;
    protectedPrivateKey: string;
    twoFactorEnabled?: boolean;
    kdfParams: {
      algorithm: "argon2id";
      memoryKiB: number;
      iterations: number;
      parallelism: number;
      salt: string;
    };
  };
  policies: OrgPolicies;
  folders: Array<{ id: string; userId: string; nameEnc: string; revision: number }>;
  ciphers: Array<{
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
    updatedAt: string;
  }>;
  collections: Array<{
    id: string;
    orgId: string;
    nameEnc: string;
    memberPermissions: Record<string, CollectionPermission>;
  }>;
  organizations: Array<{
    id: string;
    name: string;
    role: OrgRole;
    status: string;
    orgKeyEnc: string | null;
    policies: Partial<OrgPolicies>;
  }>;
}

export class KlaveoClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly onTokensUpdated?: KlaveoClientOptions["onTokensUpdated"];
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  constructor(options: KlaveoClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.onTokensUpdated = options.onTokensUpdated;
  }

  public setTokens(accessToken: string | null, refreshToken?: string | null): void {
    this.accessToken = accessToken;
    if (refreshToken !== undefined) {
      this.refreshToken = refreshToken;
    }
  }

  private async request<T>(
    path: string,
    init: RequestInit & { skipAuth?: boolean; idempotent?: boolean } = {},
    allowRefreshRetry = true,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (!init.skipAuth && this.accessToken) {
      headers.set("Authorization", `Bearer ${this.accessToken}`);
    }
    if (init.idempotent && !headers.has("Idempotency-Key")) {
      headers.set("Idempotency-Key", `klv_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: "include",
    });

    // Intento transparente de refresco si el token de acceso caduco
    if (res.status === 401 && allowRefreshRetry && !init.skipAuth && path !== "/v1/auth/refresh") {
      try {
        await this.refreshSession();
        return this.request<T>(path, init, false);
      } catch {
        // Si falla el refresco, propagar el 401 original
      }
    }

    const contentType = res.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const payload = isJson ? await res.json() : await res.text();

    if (!res.ok) {
      const apiErr = (isJson ? payload : {}) as Partial<ApiErrorResponse>;
      throw new KlaveoApiError(
        res.status,
        apiErr.error?.code ?? "INTERNAL_ERROR",
        apiErr.error?.message ?? `Error HTTP ${res.status}`,
        apiErr.error?.details,
      );
    }

    return payload as T;
  }

  // -------------------------------------------------------------------------
  // Autenticacion y cuenta
  // -------------------------------------------------------------------------
  public prelogin(email: string) {
    return this.request<{
      kdfParams: SyncPayload["profile"]["kdfParams"];
      ssoEnforced: boolean;
      ssoProvider: "oidc" | "saml" | null;
      orgId: string | null;
    }>("/v1/auth/prelogin", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email }),
    });
  }

  public disableTotp() {
    return this.request<{ enabled: boolean }>("/v1/2fa/totp/disable", {
      method: "POST",
    });
  }

  public async register(payload: {
    email: string;
    name?: string;
    authHash: string;
    kdfParams: SyncPayload["profile"]["kdfParams"];
    protectedUserKey: string;
    publicKey: string;
    protectedPrivateKey: string;
    deviceName?: string;
    deviceType?: "web" | "extension_chrome" | "extension_firefox" | "extension_edge" | "cli";
  }) {
    const res = await this.request<{
      accessToken: string;
      refreshToken?: string;
      expiresInSeconds: number;
      user: SyncPayload["profile"] & { twoFactorEnabled: boolean; emailVerified: boolean };
    }>("/v1/auth/register", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    this.setTokens(res.accessToken, res.refreshToken ?? null);
    this.onTokensUpdated?.({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    return res;
  }

  public async login(payload: {
    email: string;
    authHash: string;
    deviceName?: string;
    deviceType?: "web" | "extension_chrome" | "extension_firefox" | "extension_edge" | "cli";
    twoFactorMethod?: "totp" | "webauthn" | "recovery";
    twoFactorCode?: string;
  }) {
    const res = await this.request<{
      accessToken: string;
      refreshToken?: string;
      expiresInSeconds: number;
      user: SyncPayload["profile"] & { twoFactorEnabled: boolean; emailVerified: boolean };
    }>("/v1/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    this.setTokens(res.accessToken, res.refreshToken ?? null);
    this.onTokensUpdated?.({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    return res;
  }

  public async refreshSession() {
    const res = await this.request<{ accessToken: string; refreshToken?: string }>(
      "/v1/auth/refresh",
      {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify(this.refreshToken ? { refreshToken: this.refreshToken } : {}),
      },
      false,
    );
    this.setTokens(res.accessToken, res.refreshToken ?? this.refreshToken);
    this.onTokensUpdated?.({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    return res;
  }

  public async logout() {
    await this.request("/v1/auth/logout", { method: "POST" });
    this.setTokens(null, null);
  }

  public enableTotp() {
    return this.request<{ secret: string; otpauthUri: string }>("/v1/2fa/totp/enable", {
      method: "POST",
    });
  }

  public verifyTotp(code: string) {
    return this.request<{ enabled: boolean; recoveryCodes: string[] }>("/v1/2fa/totp/verify", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  }

  public listDevices() {
    return this.request<{
      devices: Array<{
        id: string;
        name: string;
        type: string;
        lastIp: string;
        lastSeenAt: string;
        revokedAt: string | null;
        current: boolean;
      }>;
    }>("/v1/devices");
  }

  public revokeDevice(deviceId: string) {
    return this.request<{ revoked: boolean }>(`/v1/devices/${deviceId}`, { method: "DELETE" });
  }

  // -------------------------------------------------------------------------
  // Boveda y sincronizacion
  // -------------------------------------------------------------------------
  public sync(sinceRevision?: number) {
    const qs = sinceRevision ? `?sinceRevision=${sinceRevision}` : "";
    return this.request<SyncPayload>(`/v1/sync${qs}`);
  }

  public createCipher(payload: {
    id?: string;
    orgId?: string | null;
    collectionIds?: string[];
    folderId?: string | null;
    type: CipherType;
    keyEnc: string;
    dataEnc: string;
    favorite?: boolean;
  }) {
    return this.request<SyncPayload["ciphers"][number]>("/v1/ciphers", {
      method: "POST",
      idempotent: true,
      body: JSON.stringify(payload),
    });
  }

  public updateCipher(
    id: string,
    payload: {
      dataEnc: string;
      keyEnc?: string;
      favorite?: boolean;
      folderId?: string | null;
      expectedRevision?: number;
    },
  ) {
    return this.request<SyncPayload["ciphers"][number]>(`/v1/ciphers/${id}`, {
      method: "PUT",
      idempotent: true,
      body: JSON.stringify(payload),
    });
  }

  public deleteCipher(id: string, permanent = false) {
    return this.request<{ deleted: boolean; permanent: boolean }>(
      `/v1/ciphers/${id}${permanent ? "?permanent=true" : ""}`,
      { method: "DELETE" },
    );
  }

  public restoreCipher(id: string) {
    return this.request<SyncPayload["ciphers"][number]>(`/v1/ciphers/${id}/restore`, {
      method: "POST",
    });
  }

  public createFolder(nameEnc: string) {
    return this.request<{ id: string; nameEnc: string; revision: number }>("/v1/folders", {
      method: "POST",
      idempotent: true,
      body: JSON.stringify({ nameEnc }),
    });
  }

  public createSend(payload: {
    type: "text" | "file";
    dataEnc: string;
    expiresAt: string;
    maxAccess: number;
  }) {
    return this.request<{ id: string; expiresAt: string; maxAccess: number }>("/v1/sends", {
      method: "POST",
      idempotent: true,
      body: JSON.stringify(payload),
    });
  }

  // -------------------------------------------------------------------------
  // Organizaciones y consola empresarial
  // -------------------------------------------------------------------------
  public createOrganization(payload: {
    name: string;
    billingEmail: string;
    orgKeyEnc: string;
    defaultCollectionNameEnc?: string;
  }) {
    return this.request<{ organization: { id: string; name: string } }>("/v1/orgs", {
      method: "POST",
      idempotent: true,
      body: JSON.stringify(payload),
    });
  }

  public getOrganization(orgId: string) {
    return this.request<{
      organization: { id: string; name: string; billingEmail: string; policies: OrgPolicies };
      members: Array<{
        id: string;
        userId: string | null;
        email: string;
        name: string;
        role: OrgRole;
        status: string;
        twoFactorEnabled: boolean;
        recoveryEnrolled: boolean;
        createdAt: string;
      }>;
      collections: Array<{
        id: string;
        nameEnc: string;
        memberPermissions: Record<string, CollectionPermission>;
      }>;
      groups: Array<{ id: string; name: string; memberIds: string[] }>;
    }>(`/v1/orgs/${orgId}`);
  }

  public updatePolicies(orgId: string, policies: Partial<OrgPolicies>) {
    return this.request<{ policies: OrgPolicies }>(`/v1/orgs/${orgId}/policies`, {
      method: "PUT",
      body: JSON.stringify(policies),
    });
  }

  public inviteMember(orgId: string, email: string, role: OrgRole) {
    return this.request(`/v1/orgs/${orgId}/invitations`, {
      method: "POST",
      body: JSON.stringify({ email, role }),
    });
  }

  public getOrgEvents(orgId: string, format: "json" | "csv" = "json") {
    return this.request<{
      events: Array<{
        id: string;
        createdAt: string;
        actorEmail: string | null;
        type: string;
        targetId: string | null;
        ip: string;
      }>;
    }>(`/v1/orgs/${orgId}/events?format=${format}`);
  }

  public createCollection(orgId: string, nameEnc: string) {
    return this.request<{ id: string; orgId: string; nameEnc: string }>(
      `/v1/orgs/${orgId}/collections`,
      {
        method: "POST",
        body: JSON.stringify({ nameEnc }),
      },
    );
  }

  public revokeMember(orgId: string, memberId: string) {
    return this.request<{ revoked: boolean }>(`/v1/orgs/${orgId}/members/${memberId}`, {
      method: "DELETE",
    });
  }

  public getSso(orgId: string) {
    return this.request<{ sso: SsoConfig | null }>(`/v1/orgs/${orgId}/sso`);
  }

  public updateSso(orgId: string, config: SsoConfig) {
    return this.request<{ sso: SsoConfig }>(`/v1/orgs/${orgId}/sso`, {
      method: "PUT",
      body: JSON.stringify(config),
    });
  }

  public createScimToken(orgId: string, name = "Token SCIM") {
    return this.request<{ id: string; name: string; token: string }>(
      `/v1/orgs/${orgId}/scim/tokens`,
      {
        method: "POST",
        body: JSON.stringify({ name }),
      },
    );
  }
}
