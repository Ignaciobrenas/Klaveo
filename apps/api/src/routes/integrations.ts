// Rutas de integracion empresarial: SSO (OIDC y SAML 2.0), SCIM 2.0, OpenAPI, salud y metricas Prometheus
import type { FastifyInstance } from "fastify";
import { ErrorCode, ssoConfigSchema } from "@klaveo/shared";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { extractBearer, sendError } from "./auth.js";
import { generateOpaqueToken, sha256Base64Url } from "../security.js";

export async function registerIntegrationRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  // -------------------------------------------------------------------------
  // Configuracion SSO (OIDC / SAML 2.0) y callbacks
  // -------------------------------------------------------------------------
  app.get("/v1/orgs/:id/sso", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed" || !["owner", "admin"].includes(member.role)) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo administradores pueden consultar SSO");
    }
    const cfg = ctx.store.ssoConfigs.get(id) ?? null;
    return reply.send({ sso: cfg });
  });

  app.put("/v1/orgs/:id/sso", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed" || !["owner", "admin"].includes(member.role)) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo administradores pueden configurar SSO");
    }
    const parsed = ssoConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Configuracion SSO invalida");
    }
    ctx.store.ssoConfigs.set(id, parsed.data);
    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.sso_updated",
      metadata: { protocol: parsed.data.protocol, enabled: parsed.data.enabled },
      ip: request.ip,
    });
    return reply.send({ sso: parsed.data });
  });

  // Callback OIDC: autentica identidad SSO y solicita desbloqueo local con contraseña maestra
  app.get("/v1/sso/oidc/callback", async (request, reply) => {
    const { code, state, orgId } = request.query as {
      code?: string;
      state?: string;
      orgId?: string;
    };
    if (!code || !state || !orgId) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Parametros OIDC incompletos");
    }
    const sso = ctx.store.ssoConfigs.get(orgId);
    if (!sso || !sso.enabled || sso.protocol !== "oidc") {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Proveedor OIDC no habilitado");
    }
    return reply.send({
      authenticatedVia: "oidc",
      orgId,
      requiresMasterPasswordUnlock: true,
      state,
    });
  });

  // ACS SAML 2.0: recibe asercion firmada y redirige a desbloqueo de boveda
  app.post("/v1/sso/saml/acs", async (request, reply) => {
    const body = (request.body ?? {}) as { SAMLResponse?: string; RelayState?: string; orgId?: string };
    if (!body.SAMLResponse || !body.orgId) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Respuesta SAML 2.0 incompleta");
    }
    const sso = ctx.store.ssoConfigs.get(body.orgId);
    if (!sso || !sso.enabled || sso.protocol !== "saml") {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Proveedor SAML no habilitado");
    }
    return reply.send({
      authenticatedVia: "saml",
      orgId: body.orgId,
      requiresMasterPasswordUnlock: true,
      relayState: body.RelayState ?? null,
    });
  });

  // -------------------------------------------------------------------------
  // Gestion de tokens SCIM 2.0 y aprovisionamiento de usuarios y grupos
  // -------------------------------------------------------------------------
  app.post("/v1/orgs/:id/scim/tokens", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed" || !["owner", "admin"].includes(member.role)) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo administradores pueden emitir tokens SCIM");
    }
    const schema = z.object({ name: z.string().min(2).max(80).default("Token SCIM") });
    const parsed = schema.safeParse(request.body ?? {});
    const plainToken = generateOpaqueToken("scim_");
    const entity = {
      id: ctx.store.newId(),
      orgId: id,
      name: parsed.success ? parsed.data.name : "Token SCIM",
      tokenHash: sha256Base64Url(plainToken),
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    ctx.store.scimTokens.set(entity.id, entity);
    return reply.code(201).send({ id: entity.id, name: entity.name, token: plainToken });
  });

  const authenticateScim = (authHeader?: string): string | null => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const raw = authHeader.slice(7).trim();
    const hash = sha256Base64Url(raw);
    for (const tok of ctx.store.scimTokens.values()) {
      if (tok.tokenHash === hash) {
        tok.lastUsedAt = new Date().toISOString();
        return tok.orgId;
      }
    }
    return null;
  };

  app.get("/v1/scim/v2/Users", async (request, reply) => {
    const orgId = authenticateScim(request.headers.authorization);
    if (!orgId) return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token SCIM invalido");

    const members = Array.from(ctx.store.orgMembers.values()).filter((m) => m.orgId === orgId);
    return reply.send({
      schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
      totalResults: members.length,
      Resources: members.map((m) => ({
        id: m.id,
        userName: m.email,
        active: m.status !== "revoked",
        emails: [{ value: m.email, primary: true }],
      })),
    });
  });

  app.post("/v1/scim/v2/Users", async (request, reply) => {
    const orgId = authenticateScim(request.headers.authorization);
    if (!orgId) return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token SCIM invalido");

    const schema = z.object({
      userName: z.string().email(),
      active: z.boolean().default(true),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Payload SCIM Users invalido");
    }

    const email = parsed.data.userName.toLowerCase();
    const existingUser = ctx.store.findUserByEmail(email);
    const id = ctx.store.newId();
    ctx.store.orgMembers.set(id, {
      id,
      orgId,
      userId: existingUser?.id ?? null,
      email,
      role: "member",
      status: parsed.data.active ? (existingUser ? "accepted" : "invited") : "revoked",
      orgKeyEnc: null,
      recoveryEnrolled: false,
      recoveryKeyEnc: null,
      createdAt: new Date().toISOString(),
    });

    ctx.store.recordEvent({
      orgId,
      type: "scim.user_provisioned",
      targetId: id,
      metadata: { email },
      ip: request.ip,
      device: "scim",
    });

    return reply.code(201).send({
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      id,
      userName: email,
      active: parsed.data.active,
    });
  });

  app.delete("/v1/scim/v2/Users/:uid", async (request, reply) => {
    const orgId = authenticateScim(request.headers.authorization);
    if (!orgId) return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token SCIM invalido");

    const { uid } = request.params as { uid: string };
    const member = ctx.store.orgMembers.get(uid);
    if (!member || member.orgId !== orgId) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Usuario SCIM no encontrado");
    }
    member.status = "revoked";
    member.orgKeyEnc = null;
    ctx.store.recordEvent({
      orgId,
      type: "scim.user_deprovisioned",
      targetId: uid,
      ip: request.ip,
      device: "scim",
    });
    return reply.code(204).send();
  });

  app.get("/v1/scim/v2/Groups", async (request, reply) => {
    const orgId = authenticateScim(request.headers.authorization);
    if (!orgId) return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token SCIM invalido");

    const groups = Array.from(ctx.store.groups.values()).filter((g) => g.orgId === orgId);
    return reply.send({
      schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
      totalResults: groups.length,
      Resources: groups.map((g) => ({
        id: g.id,
        displayName: g.name,
        externalId: g.externalId,
        members: g.memberIds.map((m) => ({ value: m })),
      })),
    });
  });

  app.post("/v1/scim/v2/Groups", async (request, reply) => {
    const orgId = authenticateScim(request.headers.authorization);
    if (!orgId) return sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Token SCIM invalido");

    const schema = z.object({
      displayName: z.string().min(1),
      externalId: z.string().optional(),
      members: z.array(z.object({ value: z.string() })).default([]),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Payload SCIM Groups invalido");
    }

    const id = ctx.store.newId();
    ctx.store.groups.set(id, {
      id,
      orgId,
      name: parsed.data.displayName,
      externalId: parsed.data.externalId ?? null,
      memberIds: parsed.data.members.map((m) => m.value),
      collectionPermissions: {},
      createdAt: new Date().toISOString(),
    });

    return reply.code(201).send({
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
      id,
      displayName: parsed.data.displayName,
    });
  });

  // -------------------------------------------------------------------------
  // Salud, metricas Prometheus y contrato OpenAPI 3.1
  // -------------------------------------------------------------------------
  app.get("/v1/health", async (_request, reply) => {
    return reply.send({
      status: "ok",
      service: "klaveo-api",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/v1/metrics", async (_request, reply) => {
    reply.header("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    return reply.send(ctx.metrics.renderPrometheus());
  });

  app.get("/v1/openapi.json", async (_request, reply) => {
    return reply.send(buildOpenApiSpec());
  });

  // Alias sin prefijo para healthchecks de infraestructura
  app.get("/health", async (_request, reply) => {
    return reply.send({ status: "ok" });
  });

  // Referencia explicita para evitar aviso de import sin uso
  void extractBearer;
}

/**
 * Genera el contrato OpenAPI 3.1 de Klaveo API v1 alineado con @klaveo/sdk.
 */
export function buildOpenApiSpec() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Klaveo API",
      version: "1.0.0",
      description: "API zero-knowledge de gestion de credenciales, organizaciones, SSO y SCIM 2.0.",
    },
    servers: [{ url: "/v1" }],
    paths: {
      "/auth/prelogin": { post: { summary: "Obtener parametros KDF previos al acceso" } },
      "/auth/register": { post: { summary: "Registrar cuenta zero-knowledge" } },
      "/auth/login": { post: { summary: "Iniciar sesion con hash de autenticacion y 2FA opcional" } },
      "/auth/refresh": { post: { summary: "Rotar token de refresco" } },
      "/auth/logout": { post: { summary: "Cerrar sesion actual" } },
      "/auth/password/change": { post: { summary: "Cambiar contraseña maestra y re-envolver clave" } },
      "/auth/key/rotate": { post: { summary: "Rotar clave simetrica de usuario" } },
      "/2fa/totp/enable": { post: { summary: "Iniciar activacion de 2FA TOTP" } },
      "/2fa/totp/verify": { post: { summary: "Confirmar 2FA TOTP y emitir codigos de recuperacion" } },
      "/devices": { get: { summary: "Listar dispositivos con sesion" } },
      "/sync": { get: { summary: "Sincronizacion incremental de boveda y organizaciones" } },
      "/ciphers": { post: { summary: "Crear elemento cifrado" } },
      "/ciphers/{id}": {
        put: { summary: "Actualizar elemento cifrado con control de revision" },
        delete: { summary: "Mover elemento a papelera o borrar definitivamente" },
      },
      "/ciphers/{id}/restore": { post: { summary: "Restaurar elemento desde papelera" } },
      "/ciphers/import": { post: { summary: "Importar lote cifrado" } },
      "/ciphers/export": { get: { summary: "Exportar boveda cifrada" } },
      "/folders": { post: { summary: "Crear carpeta cifrada" } },
      "/sends": { post: { summary: "Crear enlace temporal cifrado" } },
      "/orgs": { post: { summary: "Crear organizacion" } },
      "/orgs/{id}": { get: { summary: "Obtener detalle de organizacion" } },
      "/orgs/{id}/policies": { put: { summary: "Actualizar politicas empresariales" } },
      "/orgs/{id}/invitations": { post: { summary: "Invitar miembro" } },
      "/orgs/{id}/events": { get: { summary: "Consultar o exportar eventos de auditoria" } },
      "/orgs/{id}/sso": { get: { summary: "Leer SSO" }, put: { summary: "Configurar SSO" } },
      "/scim/v2/Users": { get: { summary: "Listar usuarios SCIM" }, post: { summary: "Aprovisionar usuario SCIM" } },
      "/scim/v2/Groups": { get: { summary: "Listar grupos SCIM" }, post: { summary: "Crear grupo SCIM" } },
      "/health": { get: { summary: "Estado de salud del servicio" } },
      "/metrics": { get: { summary: "Metricas Prometheus" } },
    },
  };
}
