// Primitivas de seguridad del servidor: Argon2id de authHash, JWT, sal determinista, SSRF y SIEM HMAC
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { argon2id } from "hash-wasm";

export interface JwtPayload {
  sub: string;
  email: string;
  deviceId: string;
  sessionId: string;
  iat: number;
  exp: number;
}

/**
 * Re-hashea en servidor el hash de autenticacion enviado por el cliente usando Argon2id y sal propia.
 * El servidor nunca recibe la contraseña maestra en claro.
 */
export async function hashServerAuthHash(clientAuthHash: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hashHex = await argon2id({
    password: clientAuthHash,
    salt,
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    hashLength: 32,
    outputType: "hex",
  });
  return `v1$${salt.toString("base64url")}$${hashHex}`;
}

/**
 * Verifica el hash de autenticacion en tiempo constante.
 */
export async function verifyServerAuthHash(
  clientAuthHash: string,
  storedEncoded: string,
): Promise<boolean> {
  const parts = storedEncoded.split("$");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const salt = Buffer.from(parts[1]!, "base64url");
  const expected = Buffer.from(parts[2]!, "hex");

  const actualHex = await argon2id({
    password: clientAuthHash,
    salt,
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    hashLength: 32,
    outputType: "hex",
  });
  const actual = Buffer.from(actualHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Genera una sal KDF falsa determinista para correos inexistentes en /auth/prelogin.
 * Impide que un atacante enumere que cuentas existen en el servidor.
 */
export function deriveFakePreloginSalt(email: string, pepper: string): string {
  const digest = crypto
    .createHmac("sha256", pepper)
    .update(email.trim().toLowerCase())
    .digest();
  return digest.subarray(0, 16).toString("base64url");
}

/**
 * Calcula un hash SHA-256 seguro para almacenar tokens de refresco o tokens SCIM.
 */
export function sha256Base64Url(value: string): string {
  return crypto.createHash("sha256").update(value).digest("base64url");
}

/**
 * Genera un token opaco aleatorio de alta entropia (32 bytes).
 */
export function generateOpaqueToken(prefix = ""): string {
  return `${prefix}${crypto.randomBytes(32).toString("base64url")}`;
}

/**
 * Firma un JWT compacto HS256 con duracion corta (15 min por defecto).
 */
export function signAccessToken(
  claims: Omit<JwtPayload, "iat" | "exp">,
  secret: string,
  ttlSeconds = 900,
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ ...claims, iat: now, exp: now + ttlSeconds }),
  ).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

/**
 * Verifica la firma y caducidad de un JWT HS256.
 */
export function verifyAccessToken(token: string, secret: string): JwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts as [string, string, string];
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as JwtPayload;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Firma un payload SIEM con HMAC-SHA256 y marca de tiempo para verificar autenticidad.
 */
export function signWebhookPayload(
  body: string,
  secret: string,
  timestampSec = Math.floor(Date.now() / 1000),
): { signatureHeader: string; timestampHeader: string } {
  const mac = crypto
    .createHmac("sha256", secret)
    .update(`${timestampSec}.${body}`)
    .digest("hex");
  return {
    timestampHeader: String(timestampSec),
    signatureHeader: `t=${timestampSec},v1=${mac}`,
  };
}

/**
 * Comprueba si una direccion IP pertenece a un rango privado, loopback o link-local (proteccion SSRF).
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIp(mapped);
      }
      return true;
    }
    return (
      lower === "::1" ||
      lower === "::" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80")
    );
  }
  return true;
}

/**
 * Valida una URL saliente contra SSRF exigiendo HTTPS y resolucion DNS hacia IP publica.
 */
export async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:") {
    throw new Error("Solo se permiten destinos HTTPS para integraciones salientes");
  }
  if (net.isIP(url.hostname)) {
    if (isPrivateOrReservedIp(url.hostname)) {
      throw new Error("Direccion IP privada o reservada bloqueada por politica SSRF");
    }
    return url;
  }
  const resolved = await dns.lookup(url.hostname, { all: true });
  if (resolved.length === 0 || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new Error("El host resuelve a una direccion privada bloqueada por politica SSRF");
  }
  return url;
}

/**
 * Limitador de tasa en ventana deslizante por clave (IP, correo o endpoint).
 */
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();

  public check(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length >= maxRequests) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  public reset(): void {
    this.hits.clear();
  }
}
