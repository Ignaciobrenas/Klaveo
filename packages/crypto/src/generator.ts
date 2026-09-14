// Generador criptograficamente seguro de contraseñas y frases de paso sin sesgo de modulo
import { getWebCrypto } from "./encoding.js";

const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
const LOWERCASE_NO_AMBIGUOUS = "abcdefghijkmnopqrstuvwxyz";
const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const UPPERCASE_NO_AMBIGUOUS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "0123456789";
const DIGITS_NO_AMBIGUOUS = "23456789";
const SYMBOLS = "!@#$%^&*()-_=+[]{};:,.?";

// Lista compacta y limpia de palabras en espanol sin acentos para frases memorables (256 palabras = 8 bits/palabra)
export const PASSPHRASE_WORDLIST: readonly string[] = [
  "abeto", "acero", "adobe", "agora", "agua", "aire", "aldea", "alga",
  "alivio", "alma", "alondra", "altura", "amapola", "ambar", "ancla", "andar",
  "anillo", "antena", "apoyo", "arado", "arbol", "arcilla", "arena", "arista",
  "aroma", "arroyo", "asfalto", "astro", "atardecer", "atlas", "aurora", "avena",
  "bahia", "balanza", "balcon", "bambu", "banco", "bandera", "barco", "barrio",
  "basalto", "baston", "bateria", "bellota", "berilo", "bosque", "brasa", "brisa",
  "broche", "bruma", "brujula", "cabana", "cable", "cactus", "cadena", "cadiz",
  "caliza", "calma", "camino", "campana", "canal", "canela", "canoa", "canto",
  "capitel", "caracol", "carbon", "cardo", "carpa", "carta", "cascada", "casco",
  "castor", "cauce", "cedro", "celda", "ceniza", "cereal", "cerro", "cesta",
  "ciclismo", "cielo", "ciervo", "cifra", "cima", "cinta", "cipres", "circulo",
  "cisne", "ciudad", "clavel", "clima", "cobre", "codigo", "colina", "colmena",
  "cometa", "compas", "concha", "condor", "coral", "cordel", "corona", "corteza",
  "costa", "crater", "cresta", "cristal", "cruce", "cuarzo", "cuenca", "cuerda",
  "cumbre", "cupula", "dalia", "danza", "dardo", "delta", "destello", "diadema",
  "diente", "dique", "disco", "duna", "ebano", "eclipse", "edificio", "eje",
  "encina", "enigma", "enlace", "envio", "epoca", "equipo", "ermita", "escala",
  "escudo", "esfera", "esmeralda", "espiga", "espejo", "espuma", "estacion", "estela",
  "estepa", "estrella", "estuario", "faro", "fauna", "fibra", "fiesta", "figura",
  "filo", "filtro", "flauta", "flecha", "flor", "flujo", "fogon", "fondo",
  "forja", "forma", "fortin", "fosil", "fragua", "fresno", "fronda", "fruto",
  "fuego", "fuente", "funda", "galaxia", "galeon", "galope", "gama", "gamo",
  "gancho", "garza", "gema", "girasol", "glaciar", "globo", "golfo", "goma",
  "gota", "grada", "granito", "grano", "grava", "grifo", "gruta", "guarda",
  "guia", "halcon", "haya", "hebra", "helecho", "helice", "heraldo", "hielo",
  "hierro", "higuera", "hilo", "hito", "hoja", "hondonada", "horno", "huella",
  "huerto", "ibice", "icono", "isla", "islote", "jade", "jardin", "jaspe",
  "junco", "lago", "laguna", "lampara", "lanza", "lapiz", "laurel", "lava",
  "lazo", "lecho", "legua", "lente", "libelula", "libro", "lienzo", "lila",
  "lima", "limite", "limon", "lino", "linterna", "lira", "lirio", "llama",
  "llano", "llave", "lluvia", "loma", "lona", "loto", "lucero", "luna",
];

export interface PasswordGeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous?: boolean;
  minDigits?: number;
  minSymbols?: number;
}

export interface PassphraseGeneratorOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

/**
 * Devuelve un entero aleatorio uniforme en [0, maxExclusive) usando muestreo por rechazo
 * para eliminar cualquier sesgo de modulo.
 */
export function randomIntUnbiased(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0xffffffff) {
    throw new RangeError("maxExclusive debe ser un entero positivo de 32 bits");
  }
  if (maxExclusive === 1) {
    return 0;
  }
  const cryptoApi = getWebCrypto();
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - ((maxUint32 + 1) % maxExclusive);
  const buffer = new Uint32Array(1);

  while (true) {
    cryptoApi.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value <= limit) {
      return value % maxExclusive;
    }
  }
}

/**
 * Mezcla un arreglo in-place con Fisher-Yates utilizando entropia sin sesgo.
 */
function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomIntUnbiased(i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

/**
 * Genera una contraseña aleatoria cumpliendo longitud, conjuntos seleccionados y minimos.
 */
export function generatePassword(options: PasswordGeneratorOptions): string {
  if (!Number.isInteger(options.length) || options.length < 4 || options.length > 128) {
    throw new RangeError("La longitud de la contraseña debe estar entre 4 y 128 caracteres");
  }

  const lowerPool = options.excludeAmbiguous ? LOWERCASE_NO_AMBIGUOUS : LOWERCASE;
  const upperPool = options.excludeAmbiguous ? UPPERCASE_NO_AMBIGUOUS : UPPERCASE;
  const digitPool = options.excludeAmbiguous ? DIGITS_NO_AMBIGUOUS : DIGITS;

  const activePools: string[] = [];
  const requiredChars: string[] = [];

  if (options.lowercase) {
    activePools.push(lowerPool);
    requiredChars.push(lowerPool[randomIntUnbiased(lowerPool.length)]!);
  }
  if (options.uppercase) {
    activePools.push(upperPool);
    requiredChars.push(upperPool[randomIntUnbiased(upperPool.length)]!);
  }
  if (options.digits) {
    activePools.push(digitPool);
    const minDigits = Math.max(1, options.minDigits ?? 1);
    for (let i = 0; i < minDigits; i++) {
      requiredChars.push(digitPool[randomIntUnbiased(digitPool.length)]!);
    }
  }
  if (options.symbols) {
    activePools.push(SYMBOLS);
    const minSymbols = Math.max(1, options.minSymbols ?? 1);
    for (let i = 0; i < minSymbols; i++) {
      requiredChars.push(SYMBOLS[randomIntUnbiased(SYMBOLS.length)]!);
    }
  }

  if (activePools.length === 0) {
    throw new Error("Debe activarse al menos un conjunto de caracteres");
  }
  if (requiredChars.length > options.length) {
    throw new RangeError("Los requisitos minimos superan la longitud total solicitada");
  }

  const fullPool = activePools.join("");
  const result: string[] = [...requiredChars];
  while (result.length < options.length) {
    result.push(fullPool[randomIntUnbiased(fullPool.length)]!);
  }

  return shuffleInPlace(result).join("");
}

/**
 * Genera una frase de paso con palabras aleatorias de la lista limpia.
 */
export function generatePassphrase(options: PassphraseGeneratorOptions): string {
  if (!Number.isInteger(options.words) || options.words < 3 || options.words > 12) {
    throw new RangeError("El numero de palabras debe estar entre 3 y 12");
  }

  const selected: string[] = [];
  for (let i = 0; i < options.words; i++) {
    let word = PASSPHRASE_WORDLIST[randomIntUnbiased(PASSPHRASE_WORDLIST.length)]!;
    if (options.capitalize) {
      word = word.charAt(0).toUpperCase() + word.slice(1);
    }
    selected.push(word);
  }

  if (options.includeNumber) {
    const targetIdx = randomIntUnbiased(selected.length);
    const num = randomIntUnbiased(10);
    selected[targetIdx] = `${selected[targetIdx]}${num}`;
  }

  return selected.join(options.separator);
}
