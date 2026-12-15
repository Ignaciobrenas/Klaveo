// Medidor de fortaleza local (zxcvbn) y utilidades de k-anonimato para HIBP
import { zxcvbn, zxcvbnOptions } from "@zxcvbn-ts/core";
import * as zxcvbnCommon from "@zxcvbn-ts/language-common";
import { bytesToHex, getWebCrypto, toArrayBuffer, utf8ToBytes } from "./encoding.js";
import { zeroize } from "./memory.js";

// Inicializacion unica del diccionario comun en memoria local del cliente
zxcvbnOptions.setOptions({
  dictionary: {
    ...zxcvbnCommon.dictionary,
  },
  graphs: zxcvbnCommon.adjacencyGraphs,
});

export type StrengthScore = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrengthReport {
  /** Puntuacion de 0 (muy debil) a 4 (muy fuerte) */
  score: StrengthScore;
  /** Etiqueta descriptiva en espanol para accesibilidad (nunca depender solo del color) */
  label: "Muy debil" | "Debil" | "Aceptable" | "Fuerte" | "Muy fuerte";
  /** Estimacion logaritmica de intentos de ruptura */
  guessesLog10: number;
  /** Sugerencias de mejora en espanol */
  suggestions: string[];
}

const SCORE_LABELS: Record<StrengthScore, PasswordStrengthReport["label"]> = {
  0: "Muy debil",
  1: "Debil",
  2: "Aceptable",
  3: "Fuerte",
  4: "Muy fuerte",
};

/**
 * Evalua la fortaleza de una contraseña exclusivamente en el cliente.
 */
export function evaluatePasswordStrength(
  password: string,
  userInputs: string[] = [],
): PasswordStrengthReport {
  if (!password) {
    return {
      score: 0,
      label: "Muy debil",
      guessesLog10: 0,
      suggestions: ["Introduce una contraseña de al menos 12 caracteres."],
    };
  }

  const analysis = zxcvbn(password, userInputs);
  const score = analysis.score as StrengthScore;
  const suggestions: string[] = [];

  if (password.length < 12) {
    suggestions.push("Usa al menos 12 caracteres (16 o mas para contraseñas maestras).");
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    suggestions.push("Combina mayusculas y minusculas.");
  }
  if (!/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    suggestions.push("Incluye numeros y simbolos o emplea una frase de 5 palabras.");
  }
  if (score <= 2 && suggestions.length === 0) {
    suggestions.push("Evita palabras comunes, fechas o secuencias predecibles.");
  }

  return {
    score,
    label: SCORE_LABELS[score],
    guessesLog10: Number(analysis.guessesLog10.toFixed(2)),
    suggestions,
  };
}

/**
 * Calcula el hash SHA-1 en mayusculas dividido en prefijo (5 hex) y sufijo (35 hex)
 * para consultas k-anonimas contra la API de Have I Been Pwned sin enviar la contraseña.
 */
export async function buildHibpKAnonymityHash(
  password: string,
): Promise<{ prefix: string; suffix: string }> {
  const data = utf8ToBytes(password);
  try {
    const digest = await getWebCrypto().subtle.digest("SHA-1", toArrayBuffer(data));
    const fullHex = bytesToHex(new Uint8Array(digest)).toUpperCase();
    return {
      prefix: fullHex.slice(0, 5),
      suffix: fullHex.slice(5),
    };
  } finally {
    zeroize(data);
  }
}

/**
 * Busca un sufijo SHA-1 en la respuesta textual de HIBP (formato SUFIJO:CONTEO por linea)
 * y devuelve el numero de apariciones en brechas conocidas.
 */
export function parseHibpRangeResponse(rangeBody: string, suffix: string): number {
  const target = suffix.toUpperCase();
  const lines = rangeBody.split(/\r?\n/);
  for (const line of lines) {
    const [lineSuffix, countStr] = line.trim().split(":");
    if (lineSuffix && lineSuffix.toUpperCase() === target) {
      const parsed = Number.parseInt(countStr ?? "0", 10);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
  }
  return 0;
}
