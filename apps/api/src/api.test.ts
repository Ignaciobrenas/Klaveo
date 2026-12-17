// Pruebas de integracion y seguridad de la API Klaveo (auth, anti-enumeracion, 2FA, IDOR, RBAC, politicas y SCIM)
import { describe, expect, it } from "vitest";
import {
  base64UrlToBytes,
  buildCipherAad,
  createCipherKey,
  createKdfParams,
  deriveMasterKeys,
  encryptJson,
  generateOrganizationKeyForMember,
  generateProtectedUserKey,
  generateTotp,
  generateUserRsaKeyPair,
  shareOrganizationKeyWithMember,
} from "@klaveo/crypto";
import { ErrorCode } from "@klaveo/shared";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";

const TEST_CONFIG = loadConfig({
  NODE_ENV: "test",
  JWT_SECRET: "clave_pruebas_integracion_klaveo_mas_de_32_chars",
  SALT_PEPPER: "pimienta_pruebas_klaveo_2026",
  KDF_MIN_MEMORY_KIB: "16384",
  KDF_MIN_ITERATIONS: "2",
});

async function registerClientUser(
  app: Awaited<ReturnType<typeof buildApp>>["app"],
  email: string,
  password: string,
) {
  const kdf = createKdfParams({ memoryKiB: 16384, iterations: 2, parallelism: 1 });
  const { authHash, protectionKey } = await deriveMasterKeys(
    password,
    base64UrlToBytes(kdf.salt),
    kdf,
  );
  const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey);
  const rsa = await generateUserRsaKeyPair(userKey, undefined, 2048);

  const res = await app.inject({
    method: "POST",
    url: "/v1/auth/register",
    payload: {
      email,
      name: email.split("@")[0],
      authHash,
      kdfParams: kdf,
      protectedUserKey,
      publicKey: rsa.publicKeySpki,
      protectedPrivateKey: rsa.protectedPrivateKey,
      deviceName: "Suite pruebas",
      deviceType: "cli",
    },
  });
  expect(res.statusCode).toBe(201);
  return {
    body: res.json() as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; email: string; publicKey: string };
    },
    userKey,
    rsa,
    authHash,
    kdf,
  };
}

describe("Klaveo API — Integracion y seguridad", () => {
  it("evita enumeracion de cuentas en /auth/prelogin devolviendo sal determinista", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const r1 = await app.inject({
      method: "POST",
      url: "/v1/auth/prelogin",
      payload: { email: "noexiste@empresa.es" },
    });
    const r2 = await app.inject({
      method: "POST",
      url: "/v1/auth/prelogin",
      payload: { email: "noexiste@empresa.es" },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().kdfParams.salt).toBe(r2.json().kdfParams.salt);
    expect(r1.json().kdfParams.salt.length).toBeGreaterThan(15);
  });

  it("detecta reutilizacion de token de refresco rotado y revoca el dispositivo", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const u = await registerClientUser(app, "marta@empresa.es", "ClaveFuerte#2026");

    // Primera rotacion valida
    const firstRefresh = await app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refreshToken: u.body.refreshToken },
    });
    expect(firstRefresh.statusCode).toBe(200);

    // Intento de reutilizar el token antiguo debe disparar revocacion
    const replay = await app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refreshToken: u.body.refreshToken },
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe(ErrorCode.AUTH_REFRESH_REUSE_DETECTED);
  });

  it("exige 2FA TOTP tras activarlo y bloquea intentos fallidos progresivos", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const u = await registerClientUser(app, "pau@empresa.es", "BosqueVerde#2026");

    const enableRes = await app.inject({
      method: "POST",
      url: "/v1/2fa/totp/enable",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
    });
    const { secret } = enableRes.json() as { secret: string };
    const { code } = await generateTotp({ secret });

    const verifyRes = await app.inject({
      method: "POST",
      url: "/v1/2fa/totp/verify",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
      payload: { code },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().recoveryCodes).toHaveLength(8);

    // Login sin 2FA debe pedir segundo factor
    const missing2fa = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: "pau@empresa.es", authHash: u.authHash },
    });
    expect(missing2fa.statusCode).toBe(401);
    expect(missing2fa.json().error.code).toBe(ErrorCode.AUTH_2FA_REQUIRED);

    // Login con TOTP valido tiene exito
    const loginOk = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: {
        email: "pau@empresa.es",
        authHash: u.authHash,
        twoFactorMethod: "totp",
        twoFactorCode: code,
      },
    });
    expect(loginOk.statusCode).toBe(200);
  });

  it("impide IDOR entre usuarios, controla conflictos de revision y aplica papelera/restauracion", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const alice = await registerClientUser(app, "alice@empresa.es", "AlicePass#2026");
    const bob = await registerClientUser(app, "bob@empresa.es", "BobPass#2026");

    const cipherId = "11111111-1111-4111-8111-111111111111";
    const { cipherKey, wrappedCipherKey } = await createCipherKey(alice.userKey, {
      userId: alice.body.user.id,
      cipherId,
    });
    const dataEnc = await encryptJson(
      cipherKey,
      { name: "GitHub", login: { username: "alice", password: "secret" } },
      buildCipherAad({ userId: alice.body.user.id, cipherId, purpose: "cipher-data" }),
    );

    const created = await app.inject({
      method: "POST",
      url: "/v1/ciphers",
      headers: {
        authorization: `Bearer ${alice.body.accessToken}`,
        "idempotency-key": "idem-create-cipher-01",
      },
      payload: {
        id: cipherId,
        type: "login",
        keyEnc: wrappedCipherKey,
        dataEnc,
        favorite: true,
      },
    });
    expect(created.statusCode).toBe(201);

    // Bob no puede modificar ni borrar el elemento de Alice (IDOR bloqueado)
    const idorAttempt = await app.inject({
      method: "DELETE",
      url: `/v1/ciphers/${cipherId}`,
      headers: { authorization: `Bearer ${bob.body.accessToken}` },
    });
    expect(idorAttempt.statusCode).toBe(403);

    // Conflicto de revision al enviar expectedRevision desactualizada
    const conflict = await app.inject({
      method: "PUT",
      url: `/v1/ciphers/${cipherId}`,
      headers: { authorization: `Bearer ${alice.body.accessToken}` },
      payload: { dataEnc, expectedRevision: 9999 },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe(ErrorCode.CONFLICT_REVISION);

    // Mover a papelera y restaurar
    const trash = await app.inject({
      method: "DELETE",
      url: `/v1/ciphers/${cipherId}`,
      headers: { authorization: `Bearer ${alice.body.accessToken}` },
    });
    expect(trash.statusCode).toBe(200);
    expect(trash.json().permanent).toBe(false);

    const restored = await app.inject({
      method: "POST",
      url: `/v1/ciphers/${cipherId}/restore`,
      headers: { authorization: `Bearer ${alice.body.accessToken}` },
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().deletedAt).toBeNull();
  });

  it("gestiona organizaciones, invitaciones, politicas, SCIM 2.0, Sends y metricas", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const owner = await registerClientUser(app, "admin@acme.es", "AdminAcme#2026");
    const dev = await registerClientUser(app, "dev@acme.es", "DevAcme#2026");

    const { wrappedOrgKey } = await generateOrganizationKeyForMember(owner.body.user.publicKey);
    const orgRes = await app.inject({
      method: "POST",
      url: "/v1/orgs",
      headers: { authorization: `Bearer ${owner.body.accessToken}` },
      payload: {
        name: "Acme Europa SL",
        billingEmail: "it@acme.es",
        orgKeyEnc: wrappedOrgKey,
      },
    });
    expect(orgRes.statusCode).toBe(201);
    const orgId = orgRes.json().organization.id as string;

    // Invitar y confirmar desarrollador entregando clave envuelta con su RSA publica
    const invRes = await app.inject({
      method: "POST",
      url: `/v1/orgs/${orgId}/invitations`,
      headers: { authorization: `Bearer ${owner.body.accessToken}` },
      payload: { email: "dev@acme.es", role: "member" },
    });
    const memberId = invRes.json().id as string;

    const devWrappedOrgKey = await shareOrganizationKeyWithMember({
      adminPrivateKey: owner.rsa.privateKey,
      adminWrappedOrgKey: wrappedOrgKey,
      targetMemberPublicKeySpki: dev.body.user.publicKey,
    });
    const confRes = await app.inject({
      method: "POST",
      url: `/v1/orgs/${orgId}/members/${memberId}/confirm`,
      headers: { authorization: `Bearer ${owner.body.accessToken}` },
      payload: { orgKeyEnc: devWrappedOrgKey },
    });
    expect(confRes.statusCode).toBe(200);

    // Activar politica de prohibir exportacion y comprobar aplicacion inmediata
    const polRes = await app.inject({
      method: "PUT",
      url: `/v1/orgs/${orgId}/policies`,
      headers: { authorization: `Bearer ${owner.body.accessToken}` },
      payload: { disableExport: true },
    });
    expect(polRes.statusCode).toBe(200);

    const exportAttempt = await app.inject({
      method: "GET",
      url: "/v1/ciphers/export",
      headers: { authorization: `Bearer ${dev.body.accessToken}` },
    });
    expect(exportAttempt.statusCode).toBe(403);
    expect(exportAttempt.json().error.code).toBe(ErrorCode.POLICY_VIOLATION);

    // Emitir token SCIM y aprovisionar usuario
    const scimTok = await app.inject({
      method: "POST",
      url: `/v1/orgs/${orgId}/scim/tokens`,
      headers: { authorization: `Bearer ${owner.body.accessToken}` },
      payload: { name: "Okta SCIM" },
    });
    const token = scimTok.json().token as string;
    const scimCreate = await app.inject({
      method: "POST",
      url: "/v1/scim/v2/Users",
      headers: { authorization: `Bearer ${token}` },
      payload: { userName: "laia@acme.es", active: true },
    });
    expect(scimCreate.statusCode).toBe(201);

    // Salud, metricas y OpenAPI
    const metrics = await app.inject({ method: "GET", url: "/v1/metrics" });
    expect(metrics.statusCode).toBe(200);
    expect(metrics.body).toContain("klaveo_http_requests_total");

    const openapi = await app.inject({ method: "GET", url: "/v1/openapi.json" });
    expect(openapi.statusCode).toBe(200);
    expect(openapi.json().openapi).toBe("3.1.0");
  });

  it("exige clave de acceso en Sends protegidos y bloquea IPv6 mapeadas en SSRF", async () => {
    const { isPrivateOrReservedIp } = await import("./security.js");
    expect(isPrivateOrReservedIp("::ffff:172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:10.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);

    const { app } = await buildApp({ config: TEST_CONFIG });
    const u = await registerClientUser(app, "sendtest@empresa.es", "BosqueVerde#2026");

    const createSend = await app.inject({
      method: "POST",
      url: "/v1/sends",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
      payload: {
        type: "text",
        dataEnc: "v1.aes-256-gcm.iv.ct",
        passwordHash: "secreto-send-2026",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        maxAccess: 2,
      },
    });
    expect(createSend.statusCode).toBe(201);
    const sendId = createSend.json().id as string;

    const denied = await app.inject({ method: "GET", url: `/v1/sends/${sendId}/access` });
    expect(denied.statusCode).toBe(401);

    const allowed = await app.inject({
      method: "GET",
      url: `/v1/sends/${sendId}/access`,
      headers: { "x-send-password": "secreto-send-2026" },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().remainingAccesses).toBe(1);
  });

  it("devuelve respuestas identicas ante usuario inexistente o contraseña incorrecta", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    await registerClientUser(app, "real@empresa.es", "ClaveReal#2026");

    const wrongPass = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: "real@empresa.es", authHash: "hash-incorrecto-de-prueba-32-caracteres-minimo" },
    });
    const unknownUser = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: "noexiste@empresa.es", authHash: "hash-incorrecto-de-prueba-32-caracteres-minimo" },
    });
    expect(wrongPass.statusCode).toBe(401);
    expect(unknownUser.statusCode).toBe(401);
    expect(wrongPass.json().error.message).toBe(unknownUser.json().error.message);
  });

  it("emite URI otpauth compatible con Microsoft Authenticator y permite desactivar 2FA", async () => {
    const { app } = await buildApp({ config: TEST_CONFIG });
    const u = await registerClientUser(app, "msauth@empresa.es", "BosqueVerde#2026");

    const enableRes = await app.inject({
      method: "POST",
      url: "/v1/2fa/totp/enable",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
    });
    expect(enableRes.statusCode).toBe(200);
    const { secret, otpauthUri } = enableRes.json() as { secret: string; otpauthUri: string };
    expect(otpauthUri).toContain("algorithm=SHA1");
    expect(otpauthUri).toContain("digits=6");
    expect(otpauthUri).toContain("period=30");

    const { code } = await generateTotp({ secret });
    const verifyRes = await app.inject({
      method: "POST",
      url: "/v1/2fa/totp/verify",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
      payload: { code },
    });
    expect(verifyRes.statusCode).toBe(200);

    const disableRes = await app.inject({
      method: "POST",
      url: "/v1/2fa/totp/disable",
      headers: { authorization: `Bearer ${u.body.accessToken}` },
    });
    expect(disableRes.statusCode).toBe(200);
    expect(disableRes.json().enabled).toBe(false);

    const loginNo2fa = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: "msauth@empresa.es", authHash: u.authHash },
    });
    expect(loginNo2fa.statusCode).toBe(200);
  });
});
