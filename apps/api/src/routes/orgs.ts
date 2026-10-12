// Rutas de organizaciones, roles, colecciones, grupos, politicas, recuperacion de cuenta, eventos e informes
import type { FastifyInstance } from "fastify";
import {
  collectionPermissionSchema,
  confirmMemberRequestSchema,
  createOrgRequestSchema,
  ErrorCode,
  inviteMemberRequestSchema,
  orgPoliciesSchema,
  type OrgRole,
} from "@klaveo/shared";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { assertSafeOutboundUrl, signWebhookPayload } from "../security.js";
import { sendError } from "./auth.js";

function hasOrgRole(role: OrgRole, allowed: OrgRole[]): boolean {
  return allowed.includes(role);
}

export async function registerOrgRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  // POST /v1/orgs — Crea una organizacion con clave envuelta por el propietario en cliente
  app.post("/v1/orgs", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const parsed = createOrgRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de organizacion invalidos");
    }

    const orgId = ctx.store.newId();
    const org = {
      id: orgId,
      name: parsed.data.name,
      billingEmail: parsed.data.billingEmail.toLowerCase(),
      policies: orgPoliciesSchema.parse({}),
      createdAt: new Date().toISOString(),
    };
    ctx.store.organizations.set(orgId, org);

    const memberId = ctx.store.newId();
    ctx.store.orgMembers.set(memberId, {
      id: memberId,
      orgId,
      userId: auth.sub,
      email: auth.email,
      role: "owner",
      status: "confirmed",
      orgKeyEnc: parsed.data.orgKeyEnc,
      recoveryEnrolled: false,
      recoveryKeyEnc: null,
      createdAt: new Date().toISOString(),
    });

    // Crear coleccion inicial si el cliente envia nombre cifrado
    let defaultCollection = null;
    if (parsed.data.defaultCollectionNameEnc) {
      const colId = ctx.store.newId();
      defaultCollection = {
        id: colId,
        orgId,
        nameEnc: parsed.data.defaultCollectionNameEnc,
        memberPermissions: { [memberId]: "manage" as const },
        createdAt: new Date().toISOString(),
      };
      ctx.store.collections.set(colId, defaultCollection);
    }

    ctx.store.recordEvent({
      orgId,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.created",
      targetId: orgId,
      ip: request.ip,
    });

    return reply.code(201).send({ organization: org, defaultCollection });
  });

  // GET /v1/orgs/:id — Resumen completo de organizacion, miembros, colecciones y grupos
  app.get("/v1/orgs/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed") {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "No perteneces a esta organizacion");
    }
    const org = ctx.store.organizations.get(id);
    if (!org) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Organizacion no encontrada");
    }

    const members = Array.from(ctx.store.orgMembers.values())
      .filter((m) => m.orgId === id)
      .map((m) => {
        const u = m.userId ? ctx.store.users.get(m.userId) : undefined;
        const has2fa = m.userId
          ? (ctx.store.twoFactor.get(m.userId) ?? []).some((f) => Boolean(f.enabledAt))
          : false;
        return {
          id: m.id,
          userId: m.userId,
          email: m.email,
          name: u?.name ?? m.email.split("@")[0],
          role: m.role,
          status: m.status,
          publicKey: u?.publicKey ?? null,
          twoFactorEnabled: has2fa,
          recoveryEnrolled: m.recoveryEnrolled,
          createdAt: m.createdAt,
        };
      });

    const collections = Array.from(ctx.store.collections.values()).filter((c) => c.orgId === id);
    const groups = Array.from(ctx.store.groups.values()).filter((g) => g.orgId === id);

    return reply.send({
      organization: org,
      currentMember: member,
      members,
      collections,
      groups,
    });
  });

  // PUT /v1/orgs/:id/policies — Configuracion de politicas de seguridad empresariales
  app.put("/v1/orgs/:id/policies", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed" || !hasOrgRole(member.role, ["owner", "admin"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo propietarios o administradores pueden cambiar politicas");
    }

    const org = ctx.store.organizations.get(id);
    if (!org) return sendError(reply, 404, ErrorCode.NOT_FOUND, "Organizacion no encontrada");

    const parsed = orgPoliciesSchema.safeParse({ ...org.policies, ...(request.body as object) });
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Configuracion de politicas invalida");
    }

    // Validacion SSRF si se configura webhook SIEM
    if (parsed.data.siemWebhookUrl) {
      try {
        await assertSafeOutboundUrl(parsed.data.siemWebhookUrl);
      } catch (err) {
        return sendError(reply, 400, ErrorCode.SSRF_BLOCKED, (err as Error).message);
      }
    }

    org.policies = parsed.data;
    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.policies_updated",
      targetId: id,
      ip: request.ip,
    });

    return reply.send({ policies: org.policies });
  });

  // POST /v1/orgs/:id/invitations — Invitar miembro por correo
  app.post("/v1/orgs/:id/invitations", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin", "manager"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para invitar miembros");
    }

    const parsed = inviteMemberRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de invitacion invalidos");
    }

    const email = parsed.data.email.toLowerCase();
    const existingUser = ctx.store.findUserByEmail(email);
    const memberId = ctx.store.newId();
    const invited = {
      id: memberId,
      orgId: id,
      userId: existingUser?.id ?? null,
      email,
      role: parsed.data.role,
      status: existingUser ? ("accepted" as const) : ("invited" as const),
      orgKeyEnc: null,
      recoveryEnrolled: false,
      recoveryKeyEnc: null,
      createdAt: new Date().toISOString(),
    };
    ctx.store.orgMembers.set(memberId, invited);

    for (const acc of parsed.data.collectionAccess) {
      const col = ctx.store.collections.get(acc.collectionId);
      if (col && col.orgId === id) {
        col.memberPermissions[memberId] = acc.permission;
      }
    }

    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.member_invited",
      targetId: memberId,
      metadata: { email, role: parsed.data.role },
      ip: request.ip,
    });

    return reply.code(201).send(invited);
  });

  // POST /v1/orgs/:id/members/:mid/confirm — Admin entrega la clave de organizacion cifrada con RSA del miembro
  app.post("/v1/orgs/:id/members/:mid/confirm", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id, mid } = request.params as { id: string; mid: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo administradores pueden confirmar miembros");
    }

    const target = ctx.store.orgMembers.get(mid);
    if (!target || target.orgId !== id) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Miembro no encontrado");
    }

    const parsed = confirmMemberRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Clave de organizacion envuelta invalida");
    }

    target.orgKeyEnc = parsed.data.orgKeyEnc;
    target.status = "confirmed";

    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.member_confirmed",
      targetId: mid,
      ip: request.ip,
    });

    return reply.send(target);
  });

  // DELETE /v1/orgs/:id/members/:mid — Baja de miembro y revocacion de acceso
  app.delete("/v1/orgs/:id/members/:mid", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id, mid } = request.params as { id: string; mid: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para revocar miembros");
    }

    const target = ctx.store.orgMembers.get(mid);
    if (!target || target.orgId !== id) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Miembro no encontrado");
    }
    if (target.role === "owner" && actor.role !== "owner") {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "No se puede revocar a un propietario");
    }

    target.status = "revoked";
    target.orgKeyEnc = null;

    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.member_revoked",
      targetId: mid,
      ip: request.ip,
    });

    return reply.send({ revoked: true });
  });

  // POST /v1/orgs/:id/collections — Crear coleccion cifrada
  app.post("/v1/orgs/:id/collections", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin", "manager"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para crear colecciones");
    }

    const schema = z.object({ nameEnc: z.string().min(20) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Nombre cifrado de coleccion invalido");
    }

    const col = {
      id: ctx.store.newId(),
      orgId: id,
      nameEnc: parsed.data.nameEnc,
      memberPermissions: { [actor.id]: "manage" as const },
      createdAt: new Date().toISOString(),
    };
    ctx.store.collections.set(col.id, col);

    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "collection.created",
      targetId: col.id,
      ip: request.ip,
    });

    return reply.code(201).send(col);
  });

  // PUT /v1/collections/:cid/members — Actualizar permisos de miembros sobre una coleccion
  app.put("/v1/collections/:cid/members", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { cid } = request.params as { cid: string };

    const col = ctx.store.collections.get(cid);
    if (!col) return sendError(reply, 404, ErrorCode.NOT_FOUND, "Coleccion no encontrada");

    const actor = ctx.store.getOrgMembership(col.orgId, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin", "manager"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para gestionar esta coleccion");
    }

    const schema = z.object({
      permissions: z.record(z.string(), collectionPermissionSchema),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Permisos de coleccion invalidos");
    }

    col.memberPermissions = parsed.data.permissions;
    ctx.store.recordEvent({
      orgId: col.orgId,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "collection.permissions_updated",
      targetId: cid,
      ip: request.ip,
    });

    return reply.send(col);
  });

  // POST /v1/orgs/:id/groups — Crear grupo y asignar miembros y colecciones
  app.post("/v1/orgs/:id/groups", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Solo administradores pueden gestionar grupos");
    }

    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      memberIds: z.array(z.string()).default([]),
      collectionPermissions: z.record(z.string(), collectionPermissionSchema).default({}),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de grupo invalidos");
    }

    const group = {
      id: ctx.store.newId(),
      orgId: id,
      name: parsed.data.name,
      externalId: null,
      memberIds: parsed.data.memberIds,
      collectionPermissions: parsed.data.collectionPermissions,
      createdAt: new Date().toISOString(),
    };
    ctx.store.groups.set(group.id, group);
    return reply.code(201).send(group);
  });

  // POST /v1/orgs/:id/recovery/enroll — Inscripcion voluntaria a recuperacion de cuenta empresarial
  app.post("/v1/orgs/:id/recovery/enroll", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const member = ctx.store.getOrgMembership(id, auth.sub);
    if (!member || member.status !== "confirmed") {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "No perteneces a esta organizacion");
    }

    const schema = z.object({ recoveryKeyEnc: z.string().min(20) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Clave de recuperacion envuelta invalida");
    }

    member.recoveryEnrolled = true;
    member.recoveryKeyEnc = parsed.data.recoveryKeyEnc;

    ctx.store.recordEvent({
      orgId: id,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "org.recovery_enrolled",
      targetId: member.id,
      ip: request.ip,
    });

    return reply.send({ enrolled: true });
  });

  // GET /v1/orgs/:id/events — Auditoria filtrable con exportacion JSON o CSV y firma SIEM
  app.get("/v1/orgs/:id/events", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin", "auditor"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Se requiere rol propietario, admin o auditor");
    }

    const q = request.query as { type?: string; actorId?: string; format?: string };
    const filtered = ctx.store.events.filter((e) => {
      if (e.orgId !== id) return false;
      if (q.type && e.type !== q.type) return false;
      if (q.actorId && e.actorId !== q.actorId) return false;
      return true;
    });

    if (q.format === "csv") {
      const header = "id,created_at,type,actor_email,target_id,ip,device";
      const rows = filtered.map(
        (e) =>
          `${e.id},${e.createdAt},${e.type},${e.actorEmail ?? ""},${e.targetId ?? ""},${e.ip},${e.device}`,
      );
      reply.header("Content-Type", "text/csv; charset=utf-8");
      return reply.send([header, ...rows].join("\n"));
    }

    const org = ctx.store.organizations.get(id);
    const siemPreviewSignature =
      org?.policies.siemWebhookSecret
        ? signWebhookPayload(JSON.stringify(filtered.slice(0, 1)), org.policies.siemWebhookSecret)
        : null;

    return reply.send({ events: filtered, total: filtered.length, siemPreviewSignature });
  });

  // GET /v1/orgs/:id/reports/:type — Informes de organizacion (sin 2FA, inactivos, cumplimiento)
  app.get("/v1/orgs/:id/reports/:type", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id, type } = request.params as { id: string; type: string };

    const actor = ctx.store.getOrgMembership(id, auth.sub);
    if (!actor || actor.status !== "confirmed" || !hasOrgRole(actor.role, ["owner", "admin", "auditor"])) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para consultar informes");
    }

    const members = Array.from(ctx.store.orgMembers.values()).filter(
      (m) => m.orgId === id && m.status !== "revoked",
    );

    const without2fa = members.filter((m) => {
      if (!m.userId) return true;
      return !(ctx.store.twoFactor.get(m.userId) ?? []).some((f) => Boolean(f.enabledAt));
    });

    const orgCiphers = Array.from(ctx.store.ciphers.values()).filter(
      (c) => c.orgId === id && !c.deletedAt,
    );

    return reply.send({
      reportType: type,
      generatedAt: new Date().toISOString(),
      summary: {
        totalMembers: members.length,
        confirmedMembers: members.filter((m) => m.status === "confirmed").length,
        membersWithout2fa: without2fa.length,
        recoveryEnrolledCount: members.filter((m) => m.recoveryEnrolled).length,
        totalSharedCiphers: orgCiphers.length,
      },
      membersWithout2fa: without2fa.map((m) => ({
        id: m.id,
        email: m.email,
        role: m.role,
        status: m.status,
      })),
    });
  });
}
