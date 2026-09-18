// Importadores y exportadores de boveda (Bitwarden, 1Password, LastPass, KeePass XML y CSV)
import type { CipherType, DecryptedCipherData } from "./schemas.js";

export type ImportSourceFormat =
  | "bitwarden_json"
  | "bitwarden_csv"
  | "onepassword_csv"
  | "lastpass_csv"
  | "keepass_xml"
  | "generic_csv";

export interface ImportedVaultItem {
  type: CipherType;
  folderName?: string;
  favorite?: boolean;
  data: DecryptedCipherData;
}

/**
 * Parser CSV conforme a RFC 4180 (soporta comillas dobles escapadas y saltos de linea internos).
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function escapeCsvCell(value: string): string {
  const needsQuote = /[",\r\n]/.test(value);
  const safe = value.replace(/"/g, '""');
  return needsQuote ? `"${safe}"` : safe;
}

/**
 * Importa elementos desde exportacion JSON de Bitwarden.
 */
function importBitwardenJson(raw: string): ImportedVaultItem[] {
  const parsed = JSON.parse(raw) as {
    folders?: Array<{ id: string; name: string }>;
    items?: Array<{
      type?: number;
      name?: string;
      notes?: string;
      favorite?: boolean;
      folderId?: string | null;
      fields?: Array<{ name?: string; value?: string; type?: number }>;
      login?: {
        username?: string;
        password?: string;
        totp?: string;
        uris?: Array<{ uri?: string }>;
      };
      card?: {
        cardholderName?: string;
        brand?: string;
        number?: string;
        expMonth?: string;
        expYear?: string;
        code?: string;
      };
    }>;
  };

  const folderMap = new Map<string, string>();
  for (const f of parsed.folders ?? []) {
    folderMap.set(f.id, f.name);
  }

  const out: ImportedVaultItem[] = [];
  for (const item of parsed.items ?? []) {
    const type: CipherType =
      item.type === 2 ? "note" : item.type === 3 ? "card" : item.type === 4 ? "identity" : "login";
    const folderName = item.folderId ? folderMap.get(item.folderId) : undefined;
    const customFields = (item.fields ?? [])
      .filter((f) => f.name)
      .map((f) => ({
        name: f.name!,
        value: f.value ?? "",
        type: f.type === 1 ? ("hidden" as const) : ("text" as const),
      }));

    out.push({
      type,
      folderName,
      favorite: Boolean(item.favorite),
      data: {
        name: item.name?.trim() || "Elemento importado",
        notes: item.notes ?? "",
        customFields,
        login:
          type === "login"
            ? {
                username: item.login?.username ?? "",
                password: item.login?.password ?? "",
                totpSecret: item.login?.totp || undefined,
                uris: (item.login?.uris ?? [])
                  .filter((u) => u.uri)
                  .map((u) => ({ uri: u.uri!, match: "domain" as const })),
              }
            : undefined,
        card:
          type === "card" && item.card
            ? {
                cardholderName: item.card.cardholderName ?? "",
                brand: item.card.brand ?? "",
                number: item.card.number ?? "",
                expMonth: item.card.expMonth ?? "",
                expYear: item.card.expYear ?? "",
                code: item.card.code ?? "",
              }
            : undefined,
      },
    });
  }
  return out;
}

/**
 * Importa archivos CSV de Bitwarden, 1Password, LastPass o genericos detectando encabezados.
 */
function importCsvGeneric(raw: string): ImportedVaultItem[] {
  const rows = parseCsv(raw);
  if (rows.length < 2) return [];
  const headers = rows[0]!.map((h) => h.trim().toLowerCase());

  const col = (...candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const nameIdx = col("name", "title", "sitio", "nombre");
  const urlIdx = col("login_uri", "url", "website", "uri");
  const userIdx = col("login_username", "username", "usuario", "email");
  const passIdx = col("login_password", "password", "contrasena", "contraseña");
  const totpIdx = col("login_totp", "totp", "otp");
  const notesIdx = col("notes", "extra", "notas");
  const folderIdx = col("folder", "grouping", "carpeta", "group");
  const favIdx = col("favorite", "fav");

  const items: ImportedVaultItem[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]!;
    const name = (nameIdx >= 0 ? r[nameIdx] : "")?.trim() || (urlIdx >= 0 ? r[urlIdx] : "")?.trim() || `Acceso ${i}`;
    const uri = (urlIdx >= 0 ? r[urlIdx] : "")?.trim() || "";
    const username = (userIdx >= 0 ? r[userIdx] : "")?.trim() || "";
    const password = (passIdx >= 0 ? r[passIdx] : "") || "";
    const totpSecret = (totpIdx >= 0 ? r[totpIdx] : "")?.trim() || undefined;
    const notes = (notesIdx >= 0 ? r[notesIdx] : "") || "";
    const folderName = (folderIdx >= 0 ? r[folderIdx] : "")?.trim() || undefined;
    const favRaw = (favIdx >= 0 ? r[favIdx] : "")?.trim().toLowerCase();

    items.push({
      type: "login",
      folderName,
      favorite: favRaw === "1" || favRaw === "true",
      data: {
        name,
        notes,
        customFields: [],
        login: {
          username,
          password,
          totpSecret,
          uris: uri ? [{ uri, match: "domain" }] : [],
        },
      },
    });
  }
  return items;
}

/**
 * Importa entradas desde XML exportado de KeePass 2.x sin dependencias externas.
 */
function importKeepassXml(raw: string): ImportedVaultItem[] {
  const items: ImportedVaultItem[] = [];
  const entryRegex = /<Entry>([\s\S]*?)<\/Entry>/gi;
  const fieldRegex = /<String>\s*<Key>([\s\S]*?)<\/Key>\s*<Value[^>]*>([\s\S]*?)<\/Value>\s*<\/String>/gi;

  const decodeXml = (s: string): string =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  let entryMatch: RegExpExecArray | null;
  while ((entryMatch = entryRegex.exec(raw)) !== null) {
    const body = entryMatch[1]!;
    const fields: Record<string, string> = {};
    let fieldMatch: RegExpExecArray | null;
    fieldRegex.lastIndex = 0;
    while ((fieldMatch = fieldRegex.exec(body)) !== null) {
      fields[decodeXml(fieldMatch[1]!.trim())] = decodeXml(fieldMatch[2]!);
    }
    const title = fields["Title"]?.trim();
    if (!title && !fields["UserName"] && !fields["Password"]) continue;

    items.push({
      type: "login",
      data: {
        name: title || "Entrada KeePass",
        notes: fields["Notes"] ?? "",
        customFields: [],
        login: {
          username: fields["UserName"] ?? "",
          password: fields["Password"] ?? "",
          uris: fields["URL"] ? [{ uri: fields["URL"], match: "domain" }] : [],
        },
      },
    });
  }
  return items;
}

/**
 * Punto de entrada unificado para importar bovedas externas.
 */
export function importVaultItems(
  format: ImportSourceFormat,
  content: string,
): ImportedVaultItem[] {
  switch (format) {
    case "bitwarden_json":
      return importBitwardenJson(content);
    case "keepass_xml":
      return importKeepassXml(content);
    case "bitwarden_csv":
    case "onepassword_csv":
    case "lastpass_csv":
    case "generic_csv":
      return importCsvGeneric(content);
  }
}

/**
 * Exporta elementos descifrados en formato CSV estandar compatible con migracion.
 */
export function exportVaultItemsToCsv(items: ImportedVaultItem[]): string {
  const header = [
    "folder",
    "favorite",
    "type",
    "name",
    "notes",
    "login_uri",
    "login_username",
    "login_password",
    "login_totp",
  ];
  const lines = [header.join(",")];

  for (const item of items) {
    const row = [
      item.folderName ?? "",
      item.favorite ? "1" : "0",
      item.type,
      item.data.name,
      item.data.notes,
      item.data.login?.uris[0]?.uri ?? "",
      item.data.login?.username ?? "",
      item.data.login?.password ?? "",
      item.data.login?.totpSecret ?? "",
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
}
