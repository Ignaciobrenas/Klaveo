// Rutas de boveda: sincronizacion incremental, elementos cifrados, carpetas, adjuntos, sends y acceso de emergencia
import type { FastifyInstance } from "fastify";
import {
  createCipherRequestSchema,
  createSendRequestSchema,
  ErrorCode,
  folderRequestSchema,
  updateCipherRequestSchema,
} from "@klaveo/shared";
import { z } from "zod";
import type { AppContext } from "../context.js";
import type { CipherEntity } from "../db/store.js";
import { sendError } from "./auth.js";

/**
 * Comprueba si un usuario tiene permiso de lectura o escritura sobre un elemento cifrado.
 */
function canAccessCipher(
  ctx: AppContext,
  userId: string,
  cipher: CipherEntity,
  mode: "read" | "write",
): boolean {
  if (!cipher.orgId) {
    return cipher.userId === userId;
  }
  const member = ctx.store.getOrgMembership(cipher.orgId, userId);
  if (!member || member.status !== "confirmed") return false;
  if (member.role === "owner" || member.role === "admin") return true;
  if (member.role === "auditor") return false;

  // Verificar permisos por coleccion directa o a traves de grupos
  const userGroups = Array.from(ctx.store.groups.values()).filter(
    (g) => g.orgId === cipher.orgId && g.memberIds.includes(member.id),
  );

  for (const colId of cipher.collectionIds) {
    const col = ctx.store.collections.get(colId);
    if (!col) continue;
    const directPerm = col.memberPermissions[member.id];
    const groupPerms = userGroups
      .map((g) => g.collectionPermissions[colId])
      .filter(Boolean);
    const allPerms = [directPerm, ...groupPerms].filter(Boolean);

    if (mode === "read" && allPerms.length > 0) return true;
    if (
      mode === "write" &&
      allPerms.some((p) => p === "edit" || p === "manage")
    ) {
      return true;
    }
  }
  return false;
}

export async function registerVaultRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  // GET /v1/sync — Sincronizacion completa o incremental por numero de revision
  app.get("/v1/sync", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const query = request.query as { sinceRevision?: string };
    const since = Number(query.sinceRevision ?? "0") || 0;
    ctx.metrics.inc("vault_sync_total");

    const user = ctx.store.users.get(auth.sub)!;
    const memberships = ctx.store.getUserMemberships(auth.sub);
    const confirmedOrgIds = new Set(
      memberships.filter((m) => m.status === "confirmed").map((m) => m.orgId),
    );

    const folders = Array.from(ctx.store.folders.values()).filter(
      (f) => f.userId === auth.sub && f.revision > since,
    );

    const ciphers = Array.from(ctx.store.ciphers.values()).filter(
      (c) => c.revision > since && canAccessCipher(ctx, auth.sub, c, "read"),
    );

    const collections = Array.from(ctx.store.collections.values()).filter((col) =>
      confirmedOrgIds.has(col.orgId),
    );

    const organizations = memberships.map((m) => {
      const org = ctx.store.organizations.get(m.orgId);
      return {
        id: m.orgId,
        name: org?.name ?? "",
        role: m.role,
        status: m.status,
        orgKeyEnc: m.orgKeyEnc,
        policies: org?.policies ?? {},
      };
    });

    const latestRevision = Math.max(
      since,
      ...folders.map((f) => f.revision),
      ...ciphers.map((c) => c.revision),
    );

    const twoFactorEnabled = (ctx.store.twoFactor.get(auth.sub) ?? []).some(
      (f) => f.type !== "recovery" && Boolean(f.enabledAt),
    );

    return reply.send({
      revision: latestRevision,
      profile: {
        id: user.id,
        email: user.email,
        name: user.name,
        protectedUserKey: user.protectedUserKey,
        publicKey: user.publicKey,
        protectedPrivateKey: user.protectedPrivateKey,
        kdfParams: user.kdfParams,
        twoFactorEnabled,
      },
      policies: ctx.store.getEffectiveUserPolicies(auth.sub),
      folders,
      ciphers,
      collections,
      organizations,
    });
  });

  // POST /v1/ciphers — Alta de elemento cifrado (personal u organizacion)
  app.post("/v1/ciphers", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const parsed = createCipherRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Elemento cifrado invalido");
    }

    const data = parsed.data;
    const policies = ctx.store.getEffectiveUserPolicies(auth.sub);
    if (!data.orgId && policies.disablePersonalVault) {
      return sendError(
        reply,
        403,
        ErrorCode.POLICY_VIOLATION,
        "La politica de tu organizacion prohibe crear elementos en la boveda personal",
      );
    }

    if (data.orgId) {
      const member = ctx.store.getOrgMembership(data.orgId, auth.sub);
      if (!member || member.status !== "confirmed" || member.role === "auditor") {
        return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permiso para escribir en esta organizacion");
      }
    }

    const now = new Date().toISOString();
    const cipher: CipherEntity = {
      id: data.id ?? ctx.store.newId(),
      userId: data.orgId ? null : auth.sub,
      orgId: data.orgId ?? null,
      folderId: data.folderId ?? null,
      collectionIds: data.collectionIds,
      type: data.type,
      keyEnc: data.keyEnc,
      dataEnc: data.dataEnc,
      favorite: data.favorite,
      deletedAt: null,
      revision: ctx.store.nextRevision(),
      createdAt: now,
      updatedAt: now,
    };
    ctx.store.ciphers.set(cipher.id, cipher);

    ctx.store.recordEvent({
      orgId: cipher.orgId,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "cipher.created",
      targetId: cipher.id,
      ip: request.ip,
    });

    return reply.code(201).send(cipher);
  });

  // PUT /v1/ciphers/:id — Actualizacion con control de conflictos por revision
  app.put("/v1/ciphers/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const { id } = request.params as { id: string };
    const existing = ctx.store.ciphers.get(id);
    if (!existing) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Elemento no encontrado");
    }
    if (!canAccessCipher(ctx, auth.sub, existing, "write")) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos de edicion sobre el elemento");
    }

    const parsed = updateCipherRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de actualizacion invalidos");
    }

    const data = parsed.data;
    if (data.expectedRevision !== undefined && data.expectedRevision !== existing.revision) {
      return sendError(
        reply,
        409,
        ErrorCode.CONFLICT_REVISION,
        "El elemento fue modificado en otro dispositivo; sincroniza antes de sobrescribir",
        { currentRevision: existing.revision },
      );
    }

    if (data.type) existing.type = data.type;
    if (data.keyEnc) existing.keyEnc = data.keyEnc;
    existing.dataEnc = data.dataEnc;
    if (data.favorite !== undefined) existing.favorite = data.favorite;
    if (data.folderId !== undefined) existing.folderId = data.folderId;
    if (data.collectionIds !== undefined) existing.collectionIds = data.collectionIds;
    existing.revision = ctx.store.nextRevision();
    existing.updatedAt = new Date().toISOString();

    ctx.store.recordEvent({
      orgId: existing.orgId,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "cipher.updated",
      targetId: existing.id,
      ip: request.ip,
    });

    return reply.send(existing);
  });

  // DELETE /v1/ciphers/:id — Borrado en dos pasos (papelera por defecto o definitivo con ?permanent=true)
  app.delete("/v1/ciphers/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const { id } = request.params as { id: string };
    const { permanent } = request.query as { permanent?: string };
    const existing = ctx.store.ciphers.get(id);
    if (!existing) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Elemento no encontrado");
    }
    if (!canAccessCipher(ctx, auth.sub, existing, "write")) {
      return sendError(reply, 403, ErrorCode.FORBIDDEN, "Sin permisos para eliminar este elemento");
    }

    if (permanent === "true" || existing.deletedAt) {
      ctx.store.ciphers.delete(id);
      ctx.store.recordEvent({
        orgId: existing.orgId,
        actorId: auth.sub,
        actorEmail: auth.email,
        type: "cipher.deleted_permanent",
        targetId: id,
        ip: request.ip,
      });
      return reply.send({ deleted: true, permanent: true });
    }

    existing.deletedAt = new Date().toISOString();
    existing.revision = ctx.store.nextRevision();
    ctx.store.recordEvent({
      orgId: existing.orgId,
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "cipher.trashed",
      targetId: id,
      ip: request.ip,
    });
    return reply.send({ deleted: true, permanent: false, deletedAt: existing.deletedAt });
  });

  // POST /v1/ciphers/:id/restore — Restaurar elemento desde papelera
  app.post("/v1/ciphers/:id/restore", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const { id } = request.params as { id: string };
    const existing = ctx.store.ciphers.get(id);
    if (!existing || !canAccessCipher(ctx, auth.sub, existing, "write")) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Elemento no encontrado");
    }

    existing.deletedAt = null;
    existing.revision = ctx.store.nextRevision();
    existing.updatedAt = new Date().toISOString();
    return reply.send(existing);
  });

  // POST /v1/ciphers/import — Importacion masiva cifrada en cliente
  app.post("/v1/ciphers/import", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const schema = z.object({
      folders: z.array(z.object({ id: z.string().uuid().optional(), nameEnc: z.string().min(20) })).default([]),
      ciphers: z.array(createCipherRequestSchema).max(2000),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Lote de importacion invalido");
    }

    const createdFolders = parsed.data.folders.map((f) => {
      const folder = {
        id: f.id ?? ctx.store.newId(),
        userId: auth.sub,
        nameEnc: f.nameEnc,
        revision: ctx.store.nextRevision(),
        updatedAt: new Date().toISOString(),
      };
      ctx.store.folders.set(folder.id, folder);
      return folder;
    });

    const now = new Date().toISOString();
    const createdCiphers = parsed.data.ciphers.map((c) => {
      const entity: CipherEntity = {
        id: c.id ?? ctx.store.newId(),
        userId: auth.sub,
        orgId: null,
        folderId: c.folderId ?? null,
        collectionIds: [],
        type: c.type,
        keyEnc: c.keyEnc,
        dataEnc: c.dataEnc,
        favorite: c.favorite,
        deletedAt: null,
        revision: ctx.store.nextRevision(),
        createdAt: now,
        updatedAt: now,
      };
      ctx.store.ciphers.set(entity.id, entity);
      return entity;
    });

    return reply.code(201).send({
      importedFolders: createdFolders.length,
      importedCiphers: createdCiphers.length,
    });
  });

  // GET /v1/ciphers/export — Exportacion cifrada controlada por politica de organizacion
  app.get("/v1/ciphers/export", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const policies = ctx.store.getEffectiveUserPolicies(auth.sub);
    if (policies.disableExport) {
      return sendError(
        reply,
        403,
        ErrorCode.POLICY_VIOLATION,
        "Tu organizacion ha bloqueado la exportacion de la boveda",
      );
    }

    const folders = Array.from(ctx.store.folders.values()).filter((f) => f.userId === auth.sub);
    const ciphers = Array.from(ctx.store.ciphers.values()).filter(
      (c) => !c.deletedAt && canAccessCipher(ctx, auth.sub, c, "read"),
    );

    ctx.store.recordEvent({
      actorId: auth.sub,
      actorEmail: auth.email,
      type: "vault.exported",
      ip: request.ip,
    });

    return reply.send({
      format: "klaveo-encrypted-v1",
      exportedAt: new Date().toISOString(),
      folders,
      ciphers,
    });
  });

  // -------------------------------------------------------------------------
  // Carpetas personales cifradas
  // -------------------------------------------------------------------------
  app.post("/v1/folders", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const parsed = folderRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Nombre cifrado de carpeta invalido");
    }
    const folder = {
      id: ctx.store.newId(),
      userId: auth.sub,
      nameEnc: parsed.data.nameEnc,
      revision: ctx.store.nextRevision(),
      updatedAt: new Date().toISOString(),
    };
    ctx.store.folders.set(folder.id, folder);
    return reply.code(201).send(folder);
  });

  app.put("/v1/folders/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const existing = ctx.store.folders.get(id);
    if (!existing || existing.userId !== auth.sub) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Carpeta no encontrada");
    }
    const parsed = folderRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Nombre cifrado invalido");
    }
    existing.nameEnc = parsed.data.nameEnc;
    existing.revision = ctx.store.nextRevision();
    existing.updatedAt = new Date().toISOString();
    return reply.send(existing);
  });

  app.delete("/v1/folders/:id", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const existing = ctx.store.folders.get(id);
    if (!existing || existing.userId !== auth.sub) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Carpeta no encontrada");
    }
    ctx.store.folders.delete(id);
    for (const c of ctx.store.ciphers.values()) {
      if (c.folderId === id && c.userId === auth.sub) {
        c.folderId = null;
      }
    }
    return reply.send({ deleted: true });
  });

  // -------------------------------------------------------------------------
  // Adjuntos cifrados en cliente
  // -------------------------------------------------------------------------
  app.post("/v1/ciphers/:id/attachments", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id } = request.params as { id: string };
    const cipher = ctx.store.ciphers.get(id);
    if (!cipher || !canAccessCipher(ctx, auth.sub, cipher, "write")) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Elemento no encontrado");
    }

    const schema = z.object({
      fileNameEnc: z.string().min(20),
      keyEnc: z.string().min(20),
      contentBase64: z.string().min(4),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Adjunto cifrado invalido");
    }
    const byteSize = Math.ceil((parsed.data.contentBase64.length * 3) / 4);
    if (byteSize > ctx.config.MAX_ATTACHMENT_BYTES) {
      return sendError(reply, 413, ErrorCode.PAYLOAD_TOO_LARGE, "El adjunto supera el limite configurado");
    }

    const attachment = {
      id: ctx.store.newId(),
      cipherId: id,
      fileNameEnc: parsed.data.fileNameEnc,
      size: byteSize,
      keyEnc: parsed.data.keyEnc,
      contentBase64: parsed.data.contentBase64,
      createdAt: new Date().toISOString(),
    };
    ctx.store.attachments.set(attachment.id, attachment);
    return reply.code(201).send({
      id: attachment.id,
      cipherId: attachment.cipherId,
      fileNameEnc: attachment.fileNameEnc,
      size: attachment.size,
      keyEnc: attachment.keyEnc,
      createdAt: attachment.createdAt,
    });
  });

  app.get("/v1/ciphers/:id/attachments/:aid", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const { id, aid } = request.params as { id: string; aid: string };
    const cipher = ctx.store.ciphers.get(id);
    if (!cipher || !canAccessCipher(ctx, auth.sub, cipher, "read")) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Elemento no encontrado");
    }
    const att = ctx.store.attachments.get(aid);
    if (!att || att.cipherId !== id) {
      return sendError(reply, 404, ErrorCode.NOT_FOUND, "Adjunto no encontrado");
    }
    return reply.send(att);
  });

  // -------------------------------------------------------------------------
  // Envios temporales cifrados (Sends)
  // -------------------------------------------------------------------------
  app.post("/v1/sends", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;

    const policies = ctx.store.getEffectiveUserPolicies(auth.sub);
    if (policies.disableSends) {
      return sendError(
        reply,
        403,
        ErrorCode.POLICY_VIOLATION,
        "Tu organizacion ha desactivado la creacion de enlaces temporales Send",
      );
    }

    const parsed = createSendRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de envio temporal invalidos");
    }

    const send = {
      id: ctx.store.newId(),
      userId: auth.sub,
      type: parsed.data.type,
      dataEnc: parsed.data.dataEnc,
      passwordHash: parsed.data.passwordHash ?? null,
      expiresAt: parsed.data.expiresAt,
      maxAccess: parsed.data.maxAccess,
      accessCount: 0,
      createdAt: new Date().toISOString(),
    };
    ctx.store.sends.set(send.id, send);
    return reply.code(201).send(send);
  });

  app.get("/v1/sends/:id/access", async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { password?: string };
    const providedPass =
      query.password ??
      (typeof request.headers["x-send-password"] === "string"
        ? request.headers["x-send-password"]
        : undefined);
    const send = ctx.store.sends.get(id);
    if (!send) {
      return sendError(reply, 404, ErrorCode.SEND_EXPIRED_OR_EXHAUSTED, "Enlace temporal no disponible");
    }
    if (new Date(send.expiresAt).getTime() < Date.now() || send.accessCount >= send.maxAccess) {
      return sendError(
        reply,
        410,
        ErrorCode.SEND_EXPIRED_OR_EXHAUSTED,
        "Este enlace temporal ha caducado o superado el limite de accesos",
      );
    }
    if (send.passwordHash && providedPass !== send.passwordHash) {
      return sendError(
        reply,
        401,
        ErrorCode.AUTH_UNAUTHORIZED,
        "Se requiere la clave de acceso correcta para este envio temporal",
      );
    }
    send.accessCount += 1;
    return reply.send({
      id: send.id,
      type: send.type,
      dataEnc: send.dataEnc,
      remainingAccesses: send.maxAccess - send.accessCount,
      expiresAt: send.expiresAt,
    });
  });

  // -------------------------------------------------------------------------
  // Acceso de emergencia con contacto de confianza y plazo de espera
  // -------------------------------------------------------------------------
  app.get("/v1/emergency-access", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const records = Array.from(ctx.store.emergencyAccess.values()).filter(
      (e) => e.grantorId === auth.sub || e.granteeId === auth.sub || e.granteeEmail === auth.email,
    );
    return reply.send({ emergencyAccess: records });
  });

  app.post("/v1/emergency-access", async (request, reply) => {
    const auth = ctx.requireAuth(request, reply);
    if (!auth) return;
    const schema = z.object({
      granteeEmail: z.string().email(),
      waitDays: z.number().int().min(1).max(30).default(7),
      keyEnc: z.string().min(20).optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, ErrorCode.VALIDATION_ERROR, "Datos de acceso de emergencia invalidos");
    }
    const grantee = ctx.store.findUserByEmail(parsed.data.granteeEmail);
    const entry = {
      id: ctx.store.newId(),
      grantorId: auth.sub,
      granteeId: grantee?.id ?? null,
      granteeEmail: parsed.data.granteeEmail.toLowerCase(),
      waitDays: parsed.data.waitDays,
      status: parsed.data.keyEnc ? ("confirmed" as const) : ("invited" as const),
      keyEnc: parsed.data.keyEnc ?? null,
      requestedAt: null,
      createdAt: new Date().toISOString(),
    };
    ctx.store.emergencyAccess.set(entry.id, entry);
    return reply.code(201).send(entry);
  });
}
