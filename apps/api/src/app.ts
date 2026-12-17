// Fabrica de aplicacion Fastify con redaccion de logs Pino, CORS, cookies seguras e idempotencia
import path from "node:path";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import Fastify, { type FastifyInstance } from "fastify";
import pg from "pg";
import { ErrorCode } from "@klaveo/shared";
import { type AppConfig, loadConfig } from "./config.js";
import { createAppContext } from "./context.js";
import { KlaveoDataStore } from "./db/store.js";
import { MetricsRegistry } from "./metrics.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerIntegrationRoutes } from "./routes/integrations.js";
import { registerOrgRoutes } from "./routes/orgs.js";
import { registerVaultRoutes } from "./routes/vault.js";

export interface BuildAppOptions {
  config?: AppConfig;
  store?: KlaveoDataStore;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  store: KlaveoDataStore;
  metrics: MetricsRegistry;
}> {
  const config = options.config ?? loadConfig();
  const store = options.store ?? new KlaveoDataStore();
  const devStorePath =
    !options.store && config.NODE_ENV === "development" && !config.DATABASE_URL
      ? path.resolve(process.cwd(), ".klaveo-dev-store.json")
      : null;
  if (devStorePath) {
    store.loadFromDisk(devStorePath);
  }
  const pgPool =
    !options.store && config.DATABASE_URL && config.NODE_ENV !== "test"
      ? new pg.Pool({ connectionString: config.DATABASE_URL })
      : null;
  if (pgPool) {
    try {
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS klaveo_runtime_snapshots (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      const res = await pgPool.query<{ payload: string }>(
        "SELECT payload FROM klaveo_runtime_snapshots WHERE id = 'primary'",
      );
      if (res.rows[0]?.payload) {
        store.loadSnapshotJson(res.rows[0].payload);
      }
    } catch {
      // Continuar en memoria si la base de datos aun no esta lista
    }
  }
  const metrics = new MetricsRegistry();

  const app = Fastify({
    bodyLimit: config.MAX_BODY_BYTES,
    logger:
      config.NODE_ENV === "test"
        ? false
        : {
            level: config.LOG_LEVEL,
            // Nunca registrar secretos, cabeceras de autorizacion ni cuerpos con hashes
            redact: {
              paths: [
                "req.headers.authorization",
                "req.headers.cookie",
                "res.headers['set-cookie']",
                "*.authHash",
                "*.password",
                "*.refreshToken",
                "*.protectedUserKey",
              ],
              censor: "[REDACTADO]",
            },
          },
  });

  const allowedOrigins = config.CORS_ORIGINS.split(",").map((s) => s.trim());
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin) || origin.startsWith("chrome-extension://") || origin.startsWith("moz-extension://")) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    },
    credentials: true,
  });

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  // Medicion de metricas y soporte de cabecera Idempotency-Key en escrituras
  app.addHook("onRequest", async (request, reply) => {
    (request as unknown as { _startMs: number })._startMs = Date.now();
    const idemKey = request.headers["idempotency-key"];
    if (
      typeof idemKey === "string" &&
      idemKey.length >= 8 &&
      ["POST", "PUT"].includes(request.method)
    ) {
      const cacheKey = `${request.method}:${request.url}:${idemKey}`;
      const cached = store.idempotencyCache.get(cacheKey);
      if (cached) {
        return reply.code(cached.statusCode).send(cached.body);
      }
    }
  });

  app.addHook("onSend", async (request, reply, payload) => {
    const startMs = (request as unknown as { _startMs?: number })._startMs ?? Date.now();
    metrics.inc("http_requests_total");
    metrics.observeLatency(Date.now() - startMs);
    if (reply.statusCode >= 500) {
      metrics.inc("http_errors_5xx_total");
    }

    const idemKey = request.headers["idempotency-key"];
    if (
      typeof idemKey === "string" &&
      idemKey.length >= 8 &&
      ["POST", "PUT"].includes(request.method) &&
      reply.statusCode < 500
    ) {
      const cacheKey = `${request.method}:${request.url}:${idemKey}`;
      if (!store.idempotencyCache.has(cacheKey) && typeof payload === "string") {
        try {
          store.idempotencyCache.set(cacheKey, {
            statusCode: reply.statusCode,
            body: JSON.parse(payload),
          });
        } catch {
          // Ignorar respuestas no JSON
        }
      }
    }
    if (
      devStorePath &&
      ["POST", "PUT", "DELETE", "PATCH"].includes(request.method) &&
      reply.statusCode < 400
    ) {
      store.saveToDisk(devStorePath);
    }
    if (
      pgPool &&
      ["POST", "PUT", "DELETE", "PATCH"].includes(request.method) &&
      reply.statusCode < 400
    ) {
      void pgPool
        .query(
          `INSERT INTO klaveo_runtime_snapshots (id, payload, updated_at)
           VALUES ('primary', $1, NOW())
           ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
          [store.toSnapshotJson()],
        )
        .catch(() => undefined);
    }
    return payload;
  });

  if (pgPool) {
    app.addHook("onClose", async () => {
      await pgPool.end();
    });
  }

  app.setErrorHandler((error, _request, reply) => {
    const errObj = error as { statusCode?: number; message?: string };
    const status = errObj.statusCode && errObj.statusCode >= 400 ? errObj.statusCode : 500;
    const message =
      status >= 500 ? "Error interno del servidor" : errObj.message || "Solicitud invalida";
    return reply.code(status).send({
      error: {
        code: status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_ERROR,
        message,
      },
    });
  });

  const ctx = createAppContext(config, store, metrics);
  await registerAuthRoutes(app, ctx);
  await registerVaultRoutes(app, ctx);
  await registerOrgRoutes(app, ctx);
  await registerIntegrationRoutes(app, ctx);

  return { app, store, metrics };
}
