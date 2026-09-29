// Validacion estricta de variables de entorno con Zod y lectura de Docker secrets (*_FILE)
import fs from "node:fs";
import { z } from "zod";

/**
 * Si existe una variable <NOMBRE>_FILE (patron Docker secrets), lee su contenido limpio.
 */
function resolveSecretEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const filePath = env[`${key}_FILE`];
  if (filePath && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, "utf8").trim();
  }
  return env[key];
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  SALT_PEPPER: z.string().min(16),
  PUBLIC_URL: z.string().url().default("http://localhost:5173"),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("no-reply@klaveo.local"),
  KDF_MIN_MEMORY_KIB: z.coerce.number().int().min(16384).default(16384),
  KDF_MIN_ITERATIONS: z.coerce.number().int().min(2).default(2),
  KDF_MIN_PARALLELISM: z.coerce.number().int().min(1).default(1),
  MAX_BODY_BYTES: z.coerce.number().int().positive().default(2 * 1024 * 1024),
  MAX_ATTACHMENT_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://localhost:5174,http://localhost:5175"),
});

export type AppConfig = z.infer<typeof envSchema>;

/**
 * Carga y valida la configuracion de arranque de la API.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProd = env["NODE_ENV"] === "production";
  const raw = {
    NODE_ENV: env["NODE_ENV"] ?? "development",
    PORT: env["PORT"],
    HOST: env["HOST"],
    LOG_LEVEL: env["LOG_LEVEL"],
    DATABASE_URL: resolveSecretEnv(env, "DATABASE_URL"),
    JWT_SECRET:
      resolveSecretEnv(env, "JWT_SECRET") ??
      (isProd ? "" : "desarrollo_secreto_jwt_klaveo_minimo_32_caracteres_seguros"),
    SALT_PEPPER:
      resolveSecretEnv(env, "SALT_PEPPER") ??
      (isProd ? "" : "desarrollo_pimienta_determinista_para_prelogin"),
    PUBLIC_URL: env["PUBLIC_URL"],
    SMTP_URL: resolveSecretEnv(env, "SMTP_URL"),
    MAIL_FROM: env["MAIL_FROM"],
    KDF_MIN_MEMORY_KIB: env["KDF_MIN_MEMORY_KIB"],
    KDF_MIN_ITERATIONS: env["KDF_MIN_ITERATIONS"],
    KDF_MIN_PARALLELISM: env["KDF_MIN_PARALLELISM"],
    MAX_BODY_BYTES: env["MAX_BODY_BYTES"],
    MAX_ATTACHMENT_BYTES: env["MAX_ATTACHMENT_BYTES"],
    CORS_ORIGINS: env["CORS_ORIGINS"],
  };

  return envSchema.parse(raw);
}
