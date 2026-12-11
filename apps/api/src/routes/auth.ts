// Rutas de autenticacion, sesiones con rotacion de refresco, 2FA y gestion de dispositivos
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { generateTotpSecret, verifyTotp } from "@klaveo/crypto";
import {
  changePasswordRequestSchema,
  ErrorCode,
  loginRequestSchema,
  preloginRequestSchema,
  registerRequestSchema,
  rotateKeyRequestSchema,
} from "@klaveo/shared";
import { z } from "zod";
import type { AppContext } from "../context.js";
import {
  deriveFakePreloginSalt,
  generateOpaqueToken,
  hashServerAuthHash,
  sha256Base64Url,
  signAccessToken,
  verifyServerAuthHash,
} from "../security.js";

const REFRESH_COOKIE_NAME = "klaveo_refresh";
const REFRESH_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: (typeof ErrorCode)[keyof typeof ErrorCode],
  message: string,
  details?: Record<string, unknown>,
) {
  return reply.code(statusCode).send({
    error: {
      code,
      message,
      details,
    },
  });
}

export async function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  // POST /v1/auth/prelogin — Devuelve parametros KDF o sal falsa determinista para evitar enumeracion
  app.post("/v1/auth/prelogin", async (request, reply) => {
    const parsed = preloginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Correo electronico invalido");
    }

    const email = parsed.data.email.toLowerCase();
    const user = ctx.store.findUserByEmail(email);

    // Comprobar si el dominio exige SSO en alguna organizacion
    const domain = email.split("@")[1] ?? "";
    let ssoEnforced = false;
    let ssoProvider: "oidc" | "saml" | null = null;
    let ssoOrgId: string | null = null;

    for (const [orgId, ssoCfg] of ctx.store.ssoConfigs.entries()) {
      if (ssoCfg.enabled && ssoCfg.verifiedDomains.includes(domain)) {
        const org = ctx.store.organizations.get(orgId);
        if (org?.policies.requireSso) {
          ssoEnforced = true;
          ssoProvider = ssoCfg.protocol;
          ssoOrgId = orgId;
          break;
        }
      }
    }

    if (!user) {
      return reply.send({
        kdfParams: {
          algorithm: "argon2id",
          memoryKiB: 65536,
          iterations: 3,
          parallelism: 4,
          salt: deriveFakePreloginSalt(email, ctx.config.SALT_PEPPER),
        },
        ssoEnforced,
        ssoProvider,
        orgId: ssoOrgId,
      });
    }

    return reply.send({
      kdfParams: user.kdfParams,
      ssoEnforced,
      ssoProvider,
      orgId: ssoOrgId,
    });
  });

  // POST /v1/auth/register — Alta de cuenta zero-knowledge
  app.post("/v1/auth/register", async (request, reply) => {
    const ip = request.ip;
    if (!ctx.rateLimiter.check(`register:${ip}`, 20, 60_000)) {
      return sendError(reply, 429, ErrorCode.RATE_LIMITED, "Demasiadas solicitudes de registro");
    }

    const parsed = registerRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de registro invalidos", {
        issues: parsed.error.issues,
      });
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();

    if (
      data.kdfParams.memoryKiB < ctx.config.KDF_MIN_MEMORY_KIB ||
      data.kdfParams.iterations < ctx.config.KDF_MIN_ITERATIONS
    ) {
      return sendError(
        reply,
        400,
        ErrorCode.POLICY_VIOLATION,
        "Los parametros KDF no alcanzan los minimos exigidos por el servidor",
      );
    }

    if (ctx.store.findUserByEmail(email)) {
      return sendError(
        reply,
        409,
        ErrorCode.AUTH_EMAIL_ALREADY_REGISTERED,
        "No fue posible completar el registro con este correo",
      );
    }

    const userId = ctx.store.newId();
    const serverAuthHash = await hashServerAuthHash(data.authHash);
    const verifyToken = generateOpaqueToken("vfy_");

    const user = {
      id: userId,
      email,
      name: data.name ?? null,
      authHash: serverAuthHash,
      kdfParams: data.kdfParams,
      protectedUserKey: data.protectedUserKey,
      publicKey: data.publicKey,
      protectedPrivateKey: data.protectedPrivateKey,
      emailVerified: false,
      emailVerifyToken: verifyToken,
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: new Date().toISOString(),
    };
    ctx.store.users.set(userId, user);
    ctx.store.usersByEmail.set(email, userId);

    // Vincular invitaciones pendientes a organizaciones por correo
    for (const member of ctx.store.orgMembers.values()) {
      if (member.email === email && member.status === "invited") {
        member.userId = userId;
        member.status = "accepted";
      }
    }

    const { accessToken, refreshToken } = createDeviceAndSession(ctx, {
      userId,
      email,
      deviceName: data.deviceName,
      deviceType: data.deviceType,
      ip,
    });

    ctx.store.recordEvent({
      actorId: userId,
      actorEmail: email,
      type: "user.registered",
      ip,
      device: data.deviceName,
    });

    setRefreshCookie(reply, refreshToken, ctx.config.NODE_ENV === "production");

    return reply.code(201).send({
      accessToken,
      refreshToken: data.deviceType === "web" ? undefined : refreshToken,
      expiresInSeconds: 900,
      emailVerifyToken: ctx.config.NODE_ENV === "production" ? undefined : verifyToken,
      user: formatUserProfile(ctx, user),
    });
  });

  // POST /v1/auth/login — Acceso con bloqueo progresivo, 2FA y rotacion de sesion
  app.post("/v1/auth/login", async (request, reply) => {
    const ip = request.ip;
    if (!ctx.rateLimiter.check(`login:${ip}`, 30, 60_000)) {
      return sendError(reply, 429, ErrorCode.RATE_LIMITED, "Demasiados intentos de acceso");
    }

    const parsed = loginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Solicitud de acceso invalida");
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();
    const user = ctx.store.findUserByEmail(email);

    if (!user) {
      ctx.metrics.inc("auth_login_failures_total");
      return sendError(
        reply,
        401,
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        "Credenciales incorrectas",
      );
    }

    if (user.lockedUntil && user.lockedUntil > Date.now()) {
      const waitSec = Math.ceil((user.lockedUntil - Date.now()) / 1000);
      return sendError(
        reply,
        423,
        ErrorCode.AUTH_ACCOUNT_LOCKED,
        `Cuenta bloqueada temporalmente por intentos fallidos. Reintenta en ${waitSec} s.`,
      );
    }

    const valid = await verifyServerAuthHash(data.authHash, user.authHash);
    if (!valid) {
      user.failedLoginAttempts += 1;
      ctx.metrics.inc("auth_login_failures_total");
      if (user.failedLoginAttempts >= 5) {
        // Bloqueo progresivo exponencial: 30s, 60s, 120s... hasta 15 min
        const backoffMs = Math.min(15 * 60_000, 30_000 * 2 ** (user.failedLoginAttempts - 5));
        user.lockedUntil = Date.now() + backoffMs;
      }
      return sendError(
        reply,
        401,
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        "Credenciales incorrectas",
      );
    }

    // Comprobar si tiene 2FA activo
    const activeFactors = (ctx.store.twoFactor.get(user.id) ?? []).filter((f) => f.enabledAt);
    if (activeFactors.length > 0) {
      if (!data.twoFactorCode) {
        return sendError(
          reply,
          401,
          ErrorCode.AUTH_2FA_REQUIRED,
          "Se requiere verificacion en dos pasos",
          { methods: activeFactors.map((f) => f.type) },
        );
      }

      const factorOk = await verifyUserTwoFactor(
        ctx,
        user.id,
        data.twoFactorMethod ?? "totp",
        data.twoFactorCode,
      );
      if (!factorOk) {
        ctx.metrics.inc("auth_login_failures_total");
        return sendError(reply, 401, ErrorCode.AUTH_2FA_INVALID, "Codigo 2FA invalido");
      }
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = null;

    const { accessToken, refreshToken } = createDeviceAndSession(ctx, {
      userId: user.id,
      email: user.email,
      deviceName: data.deviceName,
      deviceType: data.deviceType,
      ip,
    });

    ctx.store.recordEvent({
      actorId: user.id,
      actorEmail: user.email,
      type: "auth.login",
      ip,
      device: data.deviceName,
    });

    setRefreshCookie(reply, refreshToken, ctx.config.NODE_ENV === "production");

    return reply.send({
      accessToken,
      refreshToken: data.deviceType === "web" ? undefined : refreshToken,
      expiresInSeconds: 900,
      user: formatUserProfile(ctx, user),
    });
  });

  // POST /v1/auth/refresh — Rotacion de token de refresco con deteccion de reutilizacion
  app.post("/v1/auth/refresh", async (request, reply) => {
    const body = (request.body ?? {}) as { refreshToken?: string };
    const rawRefresh = body.refreshToken ?? request.cookies[REFRESH_COOKIE_NAME];
    if (!rawRefresh) {
      return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token de refresco ausente");
    }

    const hash = sha256Base64Url(rawRefresh);
    const sessionId = ctx.store.sessionsByRefreshHash.get(hash);
    const session = sessionId ? ctx.store.sessions.get(sessionId) : undefined;

    if (!session) {
      return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Sesion invalida");
    }

    // Deteccion de reutilizacion de token rotado: revocar toda la familia del dispositivo
    if (session.replacedBy || session.revokedAt) {
      for (const s of ctx.store.sessions.values()) {
        if (s.deviceId === session.deviceId) {
          s.revokedAt = new Date().toISOString();
        }
      }
      const dev = ctx.store.devices.get(session.deviceId);
      if (dev) dev.revokedAt = new Date().toISOString();

      ctx.store.recordEvent({
        actorId: session.userId,
        type: "auth.refresh_reuse_detected",
        targetId: session.deviceId,
        ip: request.ip,
      });

      return sendError(
        reply,
        401,
        ErrorCode.AUTH_REFRESH_REUSE_DETECTED,
        "Se detecto reutilizacion de token; la sesion ha sido revocada por seguridad",
      );
    }

    if (session.expiresAt < Date.now()) {
      return sendError(reply, 401, ErrorCode.AUTH_TOKEN_EXPIRED, "El token de refresco ha caducado");
    }

    const user = ctx.store.users.get(session.userId);
    const device = ctx.store.devices.get(session.deviceId);
    if (!user || !device || device.revokedAt) {
      return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Dispositivo revocado");
    }

    // Rotar token de refresco
    const nextRefresh = generateOpaqueToken("rft_");
    const nextHash = sha256Base64Url(nextRefresh);
    const nextSessionId = ctx.store.newId();

    session.replacedBy = nextSessionId;
    ctx.store.sessions.set(nextSessionId, {
      id: nextSessionId,
      deviceId: device.id,
      userId: user.id,
      refreshHash: nextHash,
      expiresAt: Date.now() + REFRESH_TTL_MS,
      replacedBy: null,
      revokedAt: null,
    });
    ctx.store.sessionsByRefreshHash.set(nextHash, nextSessionId);

    device.lastSeenAt = new Date().toISOString();
    device.lastIp = request.ip;

    const accessToken = signAccessToken(
      { sub: user.id, email: user.email, deviceId: device.id, sessionId: nextSessionId },
      ctx.config.JWT_SECRET,
      900,
    );

    setRefreshCookie(reply, nextRefresh, ctx.config.NODE_ENV === "production");

    return reply.send({
      accessToken,
      refreshToken: body.refreshToken ? nextRefresh : undefined,
      expiresInSeconds: 900,
    });
  });

  // POST /v1/auth/logout — Revoca la sesion actual y limpia cookie
  app.post("/v1/auth/logout", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const session = ctx.store.sessions.get(auth.sessionId);
    if (session) {
      session.revokedAt = new Date().toISOString();
    }
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return reply.send({ ok: true });
  });

  // POST /v1/auth/verify-email
  app.post("/v1/auth/verify-email", async (request, reply) => {
    const schema = z.object({ token: z.string().min(8) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Token de verificacion invalido");
    }
    const user = Array.from(ctx.store.users.values()).find(
      (u) => u.emailVerifyToken === parsed.data.token,
    );
    if (!user) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Token de verificacion no encontrado");
    }
    user.emailVerified = true;
    return reply.send({ verified: true });
  });

  // POST /v1/auth/password/change — Re-envoltura de clave de usuario
  app.post("/v1/auth/password/change", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const parsed = changePasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de cambio de contraseña invalidos");
    }

    const user = ctx.store.users.get(auth.sub)!;
    const valid = await verifyServerAuthHash(parsed.data.currentAuthHash, user.authHash);
    if (!valid) {
      return sendError(reply, 401, ErrorCode.AUTH_INVALID_CREDENTIALS, "Contraseña maestra actual incorrecta");
    }

    user.authHash = await hashServerAuthHash(parsed.data.newAuthHash);
    user.kdfParams = parsed.data.newKdfParams;
    user.protectedUserKey = parsed.data.newProtectedUserKey;

    ctx.store.recordEvent({
      actorId: user.id,
      actorEmail: user.email,
      type: "auth.password_changed",
      ip: request.ip,
    });

    return reply.send({ ok: true });
  });

  // POST /v1/auth/key/rotate — Rotacion completa de clave de usuario
  app.post("/v1/auth/key/rotate", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const parsed = rotateKeyRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Solicitud de rotacion invalida");
    }

    const user = ctx.store.users.get(auth.sub)!;
    const valid = await verifyServerAuthHash(parsed.data.currentAuthHash, user.authHash);
    if (!valid) {
      return sendError(reply, 401, ErrorCode.AUTH_INVALID_CREDENTIALS, "Contraseña maestra actual incorrecta");
    }

    user.protectedUserKey = parsed.data.newProtectedUserKey;
    if (parsed.data.newProtectedPrivateKey) {
      user.protectedPrivateKey = parsed.data.newProtectedPrivateKey;
    }

    for (const c of parsed.data.ciphers) {
      const existing = ctx.store.ciphers.get(c.id);
      if (existing && existing.userId === user.id && !existing.orgId) {
        existing.keyEnc = c.keyEnc;
        existing.revision = ctx.store.nextRevision();
      }
    }

    for (const f of parsed.data.folders) {
      const existing = ctx.store.folders.get(f.id);
      if (existing && existing.userId === user.id) {
        existing.nameEnc = f.nameEnc;
        existing.revision = ctx.store.nextRevision();
      }
    }

    ctx.store.recordEvent({
      actorId: user.id,
      actorEmail: user.email,
      type: "auth.user_key_rotated",
      ip: request.ip,
    });

    return reply.send({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 2FA: TOTP, WebAuthn y codigos de recuperacion
  // -------------------------------------------------------------------------
  app.post("/v1/2fa/totp/enable", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const secret = generateTotpSecret(20);
    const list = (ctx.store.twoFactor.get(auth.sub) ?? []).filter((f) => f.type !== "totp");
    list.push({
      id: ctx.store.newId(),
      userId: auth.sub,
      type: "totp",
      secretEnc: secret,
      enabledAt: null,
    });
    ctx.store.twoFactor.set(auth.sub, list);

    return reply.send({
      secret,
      otpauthUri: `otpauth://totp/Klaveo:${encodeURIComponent(auth.email)}?secret=${secret}&issuer=Klaveo&algorithm=SHA1&digits=6&period=30`,
    });
  });

  app.post("/v1/2fa/totp/disable", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const remaining = (ctx.store.twoFactor.get(auth.sub) ?? []).filter((f) => f.type !== "totp");
    const hasWebauthn = remaining.some((f) => f.type === "webauthn" && f.enabledAt);
    ctx.store.twoFactor.set(
      auth.sub,
      hasWebauthn ? remaining : remaining.filter((f) => f.type !== "recovery"),
    );

    ctx.store.recordEvent({
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "2fa.totp_disabled",
      ip: request.ip,
    });

    return reply.send({ enabled: false });
  });

  app.post("/v1/2fa/totp/verify", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const schema = z.object({ code: z.string().min(6).max(8) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Codigo TOTP invalido");
    }

    const list = ctx.store.twoFactor.get(auth.sub) ?? [];
    const totp = list.find((f) => f.type === "totp");
    if (!totp) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "No hay configuracion TOTP pendiente");
    }

    const ok = await verifyTotp(parsed.data.code, { secret: totp.secretEnc });
    if (!ok) {
      return sendError(reply, 400, ErrorCode.AUTH_2FA_INVALID, "El codigo TOTP no coincide");
    }

    totp.enabledAt = new Date().toISOString();
    const recoveryCodes = generateRecoveryCodes(ctx, auth.sub);

    ctx.store.recordEvent({
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "2fa.totp_enabled",
      ip: request.ip,
    });

    return reply.send({ enabled: true, recoveryCodes });
  });

  app.post("/v1/2fa/webauthn/register", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const schema = z.object({
      credentialId: z.string().min(8),
      publicKey: z.string().min(16),
      label: z.string().min(1).max(80).default("Llave de seguridad"),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos WebAuthn invalidos");
    }

    const list = ctx.store.twoFactor.get(auth.sub) ?? [];
    list.push({
      id: ctx.store.newId(),
      userId: auth.sub,
      type: "webauthn",
      secretEnc: JSON.stringify(parsed.data),
      enabledAt: new Date().toISOString(),
    });
    ctx.store.twoFactor.set(auth.sub, list);

    return reply.code(201).send({ registered: true, label: parsed.data.label });
  });

  app.post("/v1/2fa/recovery/regenerate", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const codes = generateRecoveryCodes(ctx, auth.sub);
    return reply.send({ recoveryCodes: codes });
  });

  // -------------------------------------------------------------------------
  // Dispositivos activos y revocacion
  // -------------------------------------------------------------------------
  app.get("/v1/devices", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const devices = Array.from(ctx.store.devices.values())
      .filter((d) => d.userId === auth.sub)
      .map((d) => ({
        ...d,
        current: d.id === auth.deviceId,
      }));
    return reply.send({ devices });
  });

  app.delete("/v1/devices/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const { id } = request.params as { id: string };
    const dev = ctx.store.devices.get(id);
    if (!dev || dev.userId !== auth.sub) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Dispositivo no encontrado");
    }

    dev.revokedAt = new Date().toISOString();
    for (const s of ctx.store.sessions.values()) {
      if (s.deviceId === id) {
        s.revokedAt = new Date().toISOString();
      }
    }
    return reply.send({ revoked: true });
  });
}

function createDeviceAndSession(
  ctx: AppContext,
  params: { userId: string; email: string; deviceName: string; deviceType: string; ip: string },
) {
  const deviceId = ctx.store.newId();
  ctx.store.devices.set(deviceId, {
    id: deviceId,
    userId: params.userId,
    name: params.deviceName,
    type: params.deviceType,
    lastIp: params.ip,
    lastSeenAt: new Date().toISOString(),
    revokedAt: null,
  });

  const refreshToken = generateOpaqueToken("rft_");
  const refreshHash = sha256Base64Url(refreshToken);
  const sessionId = ctx.store.newId();
  ctx.store.sessions.set(sessionId, {
    id: sessionId,
    deviceId,
    userId: params.userId,
    refreshHash,
    expiresAt: Date.now() + REFRESH_TTL_MS,
    replacedBy: null,
    revokedAt: null,
  });
  ctx.store.sessionsByRefreshHash.set(refreshHash, sessionId);

  const accessToken = signAccessToken(
    { sub: params.userId, email: params.email, deviceId, sessionId },
    ctx.config.JWT_SECRET,
    900,
  );
  return { accessToken, refreshToken, deviceId, sessionId };
}

function setRefreshCookie(reply: FastifyReply, token: string, isProd: boolean): void {
  reply.setCookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/",
    maxAge: Math.floor(REFRESH_TTL_MS / 1000),
  });
}

function formatUserProfile(ctx: AppContext, user: ReturnType<AppContext["store"]["users"]["get"]> & {}) {
  const activeFactors = (ctx.store.twoFactor.get(user.id) ?? []).filter((f) => f.enabledAt);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
    kdfParams: user.kdfParams,
    protectedUserKey: user.protectedUserKey,
    publicKey: user.publicKey,
    protectedPrivateKey: user.protectedPrivateKey,
    twoFactorEnabled: activeFactors.length > 0,
  };
}

function generateRecoveryCodes(ctx: AppContext, userId: string): string[] {
  const codes = Array.from({ length: 8 }, () =>
    generateOpaqueToken("").slice(0, 10).toUpperCase(),
  );
  const hashed = codes.map((c) => sha256Base64Url(c));
  const list = (ctx.store.twoFactor.get(userId) ?? []).filter((f) => f.type !== "recovery");
  list.push({
    id: ctx.store.newId(),
    userId,
    type: "recovery",
    secretEnc: JSON.stringify(hashed),
    enabledAt: new Date().toISOString(),
  });
  ctx.store.twoFactor.set(userId, list);
  return codes;
}

async function verifyUserTwoFactor(
  ctx: AppContext,
  userId: string,
  method: "totp" | "webauthn" | "recovery",
  code: string,
): Promise<boolean> {
  const list = ctx.store.twoFactor.get(userId) ?? [];
  if (method === "totp") {
    const totp = list.find((f) => f.type === "totp" && f.enabledAt);
    if (!totp) return false;
    return verifyTotp(code, { secret: totp.secretEnc });
  }
  if (method === "recovery") {
    const rec = list.find((f) => f.type === "recovery" && f.enabledAt);
    if (!rec) return false;
    const hashes = JSON.parse(rec.secretEnc) as string[];
    const candidateHash = sha256Base64Url(code.trim().toUpperCase());
    const idx = hashes.indexOf(candidateHash);
    if (idx === -1) return false;
    hashes.splice(idx, 1);
    rec.secretEnc = JSON.stringify(hashes);
    return true;
  }
  // WebAuthn: verifica coincidencia de credentialId registrado
  return list.some((f) => {
    if (f.type !== "webauthn" || !f.enabledAt) return false;
    const data = JSON.parse(f.secretEnc) as { credentialId: string };
    return data.credentialId === code;
  });
}

export function extractBearer(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim();
}
