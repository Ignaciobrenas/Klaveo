// Utilidades puras de dominios excluidos, generacion de alias/usuarios y ordenacion por uso reciente
import { randomBytes } from "@klaveo/crypto";

const USERNAME_ADJECTIVES = [
  "abeto",
  "alce",
  "ambar",
  "brisa",
  "cedro",
  "cobre",
  "cuarzo",
  "ebano",
  "enebro",
  "faro",
  "jade",
  "lago",
  "lino",
  "marfil",
  "musgo",
  "niebla",
  "olivo",
  "onix",
  "pino",
  "roble",
  "sauce",
  "sierra",
  "tilo",
  "trigo",
];

const USERNAME_NOUNS = [
  "acero",
  "ancla",
  "arco",
  "astro",
  "bosque",
  "bruma",
  "caudal",
  "cima",
  "clave",
  "delta",
  "escudo",
  "estela",
  "forja",
  "halcon",
  "llave",
  "lince",
  "norte",
  "orbita",
  "pulso",
  "rumbo",
  "sello",
  "senda",
  "torre",
  "viento",
];

/**
 * Normaliza una URL o nombre de host a un dominio limpio en minusculas (sin www. ni puerto).
 */
export function normalizeExcludedDomain(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const u = trimmed.includes("://") ? new URL(trimmed) : new URL(`https://${trimmed}`);
    const host = u.hostname.replace(/^www\./, "");
    if (!host || (!host.includes(".") && host !== "localhost" && host !== "127.0.0.1")) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

/**
 * Comprueba si una URL coincide con algun dominio de la lista de exclusion ("Nunca guardar").
 */
export function isUrlExcluded(rawUrl: string, excludedDomains: string[]): boolean {
  if (excludedDomains.length === 0) return false;
  const host = normalizeExcludedDomain(rawUrl);
  if (!host) return false;
  return excludedDomains.some((dom) => {
    const cleanDom = normalizeExcludedDomain(dom);
    if (!cleanDom) return false;
    return host === cleanDom || host.endsWith(`.${cleanDom}`);
  });
}

function randomInt(max: number): number {
  const buf = randomBytes(4);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return view.getUint32(0) % max;
}

/**
 * Genera un alias con subdireccionamiento (+tag) basado en el correo del usuario y el sitio activo.
 */
export function generatePlusEmailAlias(baseEmail: string, siteUrl?: string): string {
  const cleanEmail = baseEmail.trim().toLowerCase();
  const atIdx = cleanEmail.indexOf("@");
  const suffix = String(100 + randomInt(900));

  let siteTag = "klaveo";
  if (siteUrl) {
    const host = normalizeExcludedDomain(siteUrl);
    if (host) {
      const firstLabel = host.split(".")[0]?.replace(/[^a-z0-9]/g, "") ?? "";
      if (firstLabel.length >= 2) {
        siteTag = firstLabel.slice(0, 14);
      }
    }
  }

  if (atIdx <= 0 || atIdx === cleanEmail.length - 1) {
    return `${generateRandomHandle()}@ejemplo.com`;
  }

  const localPart = cleanEmail.slice(0, atIdx).split("+")[0] || "usuario";
  const domainPart = cleanEmail.slice(atIdx + 1);
  return `${localPart}+${siteTag}${suffix}@${domainPart}`;
}

/**
 * Genera un identificador de usuario aleatorio legible con entropia criptografica WebCrypto.
 */
export function generateRandomHandle(): string {
  const adj = USERNAME_ADJECTIVES[randomInt(USERNAME_ADJECTIVES.length)]!;
  const noun = USERNAME_NOUNS[randomInt(USERNAME_NOUNS.length)]!;
  const num = 10 + randomInt(90);
  return `${adj}.${noun}${num}`;
}

/**
 * Ordena elementos priorizando uso reciente, luego favoritos y finalmente orden alfabetico.
 */
export function sortEntriesByUsage<T extends { id: string; favorite: boolean; data: { name: string } }>(
  items: T[],
  lastUsedMap: Record<string, number>,
): T[] {
  return [...items].sort((a, b) => {
    const ua = lastUsedMap[a.id] ?? 0;
    const ub = lastUsedMap[b.id] ?? 0;
    if (ua !== ub) return ub - ua;
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    return a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" });
  });
}
