// Coincidencia de URIs basada en Public Suffix List (tldts) para autorrelleno seguro
import { parse as parseDomain } from "tldts";
import type { UriMatchMode } from "./schemas.js";

/**
 * Normaliza una cadena URL anadiendo https:// si no tiene esquema explicito.
 */
function safeParseUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    try {
      return new URL(`https://${trimmed}`);
    } catch {
      return null;
    }
  }
}

/**
 * Comprueba si una URI guardada en un elemento coincide con la URL activa de una pestana.
 * Protege contra esquemas peligrosos (javascript:, data:) y subdominios de sufijos publicos.
 */
export function matchUri(
  storedUri: string,
  targetPageUrl: string,
  mode: UriMatchMode = "domain",
): boolean {
  if (mode === "never") {
    return false;
  }

  const target = safeParseUrl(targetPageUrl);
  if (!target || (target.protocol !== "https:" && target.protocol !== "http:")) {
    return false;
  }

  if (mode === "regex") {
    try {
      // Limite de longitud para mitigar expresiones regulares costosas
      if (storedUri.length > 256) return false;
      const regex = new RegExp(storedUri, "i");
      return regex.test(target.href);
    } catch {
      return false;
    }
  }

  if (mode === "starts_with") {
    const normalizedStored = safeParseUrl(storedUri)?.href ?? storedUri.trim();
    return target.href.toLowerCase().startsWith(normalizedStored.toLowerCase());
  }

  if (mode === "exact") {
    const stored = safeParseUrl(storedUri);
    if (!stored) return false;
    return stored.href.replace(/\/$/, "") === target.href.replace(/\/$/, "");
  }

  const stored = safeParseUrl(storedUri);
  if (!stored) return false;

  if (mode === "host") {
    const storedPort = stored.port || (stored.protocol === "https:" ? "443" : "80");
    const targetPort = target.port || (target.protocol === "https:" ? "443" : "80");
    return (
      stored.hostname.toLowerCase() === target.hostname.toLowerCase() &&
      storedPort === targetPort
    );
  }

  // Modo "domain": compara el dominio registrable eTLD+1 incluyendo dominios privados de PSL (p. ej. github.io)
  const storedInfo = parseDomain(stored.hostname, { allowPrivateDomains: true });
  const targetInfo = parseDomain(target.hostname, { allowPrivateDomains: true });

  if (storedInfo.domain && targetInfo.domain) {
    return storedInfo.domain.toLowerCase() === targetInfo.domain.toLowerCase();
  }

  // Fallback para localhost o direcciones IP
  return stored.hostname.toLowerCase() === target.hostname.toLowerCase();
}

/**
 * Indica si una URL usa transporte HTTP sin cifrar (excluido localhost para desarrollo).
 */
export function isInsecureUrl(rawUrl: string): boolean {
  const parsed = safeParseUrl(rawUrl);
  if (!parsed) return false;
  if (parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
}
