// Contexto compartido de la API (configuracion, almacenamiento, metricas y guardia de autenticacion)
import type { FastifyReply, FastifyRequest } from "fastify";
import { ErrorCode } from "@klaveo/shared";
import type { AppConfig } from "./config.js";
import type { KlaveoDataStore } from "./db/store.js";
import type { MetricsRegistry } from "./metrics.js";
import { extractBearer, sendError } from "./routes/auth.js";
import {
  type JwtPayload,
  SlidingWindowRateLimiter,
  verifyAccessToken,
} from "./security.js";

export interface AppContext {
  config: AppConfig;
  store: KlaveoDataStore;
  metrics: MetricsRegistry;
  rateLimiter: SlidingWindowRateLimiter;
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => JwtPayload | null;
}

export function createAppContext(
  config: AppConfig,
  store: KlaveoDataStore,
  metrics: MetricsRegistry,
): AppContext {
  const rateLimiter = new SlidingWindowRateLimiter();

  const requireAuth = (request: FastifyRequest, reply: FastifyReply): JwtPayload | null => {
    const token = extractBearer(request);
    if (!token) {
      sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "Se requiere autenticacion");
      return null;
    }
    const payload = verifyAccessToken(token, config.JWT_SECRET);
    if (!payload) {
      sendError(reply, 401, ErrorCode.AUTH_TOKEN_EXPIRED, "Token de acceso invalido o caducado");
      return null;
    }
    const dev = store.devices.get(payload.deviceId);
    if (!dev || dev.revokedAt) {
      sendError(reply, 401, ErrorCode.AUTH_UNAUTHORIZED, "La sesion de este dispositivo fue revocada");
      return null;
    }
    return payload;
  };

  return {
    config,
    store,
    metrics,
    rateLimiter,
    requireAuth,
  };
}
