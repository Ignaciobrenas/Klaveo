// Pruebas unitarias de @klaveo/shared: esquemas, URI matcher, importadores e i18n
import { describe, expect, it } from "vitest";
import {
  detectBrowserLocale,
  exportVaultItemsToCsv,
  importVaultItems,
  isInsecureUrl,
  matchUri,
  migrateExtensionSettings,
  orgPoliciesSchema,
  translate,
} from "./index.js";

describe("Coincidencia de URIs con Public Suffix List", () => {
  it("empareja subdominios del mismo dominio registrable pero bloquea sufijos publicos", () => {
    expect(matchUri("https://app.github.com/login", "https://gist.github.com/u", "domain")).toBe(true);
    expect(matchUri("https://empresa.co.uk", "https://admin.empresa.co.uk/panel", "domain")).toBe(true);
    expect(matchUri("https://foo.github.io", "https://bar.github.io", "domain")).toBe(false);
    expect(matchUri("https://github.com", "javascript:alert(1)", "domain")).toBe(false);
  });

  it("respeta los modos host, starts_with, exact, regex y never", () => {
    expect(matchUri("https://a.example.com", "https://b.example.com", "host")).toBe(false);
    expect(matchUri("https://a.example.com:8443", "https://a.example.com:8443/app", "host")).toBe(true);
    expect(matchUri("https://a.example.com/admin", "https://a.example.com/admin/users", "starts_with")).toBe(true);
    expect(matchUri("https://a.example.com/login", "https://a.example.com/login", "exact")).toBe(true);
    expect(matchUri("^https://.*\\.klaveo\\.dev/login$", "https://eu.klaveo.dev/login", "regex")).toBe(true);
    expect(matchUri("https://github.com", "https://github.com", "never")).toBe(false);
  });

  it("detecta URLs HTTP inseguras exceptuando localhost", () => {
    expect(isInsecureUrl("http://intranet.empresa.es/login")).toBe(true);
    expect(isInsecureUrl("https://intranet.empresa.es/login")).toBe(false);
    expect(isInsecureUrl("http://localhost:5173")).toBe(false);
  });
});

describe("Importadores y exportadores", () => {
  it("importa Bitwarden JSON, KeePass XML y CSV, y exporta a CSV", () => {
    const bwJson = JSON.stringify({
      folders: [{ id: "f1", name: "Infra" }],
      items: [
        {
          type: 1,
          name: "AWS Consola",
          folderId: "f1",
          favorite: true,
          login: {
            username: "admin@empresa.es",
            password: "Str0ng!Password",
            uris: [{ uri: "https://console.aws.amazon.com" }],
          },
        },
      ],
    });
    const fromBw = importVaultItems("bitwarden_json", bwJson);
    expect(fromBw).toHaveLength(1);
    expect(fromBw[0]!.folderName).toBe("Infra");
    expect(fromBw[0]!.data.login?.username).toBe("admin@empresa.es");

    const kpXml = `<KeePassFile><Root><Group><Entry>
      <String><Key>Title</Key><Value>GitLab</Value></String>
      <String><Key>UserName</Key><Value>dev</Value></String>
      <String><Key>Password</Key><Value>p4ss&amp;word</Value></String>
      <String><Key>URL</Key><Value>https://gitlab.com</Value></String>
    </Entry></Group></Root></KeePassFile>`;
    const fromKp = importVaultItems("keepass_xml", kpXml);
    expect(fromKp).toHaveLength(1);
    expect(fromKp[0]!.data.login?.password).toBe("p4ss&word");

    const csv = exportVaultItemsToCsv([...fromBw, ...fromKp]);
    const reimported = importVaultItems("generic_csv", csv);
    expect(reimported).toHaveLength(2);
    expect(reimported[0]!.data.name).toBe("AWS Consola");
  });
});

describe("Esquemas, politicas e i18n", () => {
  it("aplica valores por defecto en politicas y ajustes de extension", () => {
    const policies = orgPoliciesSchema.parse({});
    expect(policies.masterPasswordMinLength).toBe(12);
    expect(policies.minKdfMemoryKiB).toBe(65536);

    const settings = migrateExtensionSettings({ theme: "light" });
    expect(settings.theme).toBe("light");
    expect(settings.clipboardClearSeconds).toBe(30);
    expect(settings.autofillOnPageLoad).toBe(false);
  });

  it("traduce e interpola mensajes en es, ca y en", () => {
    expect(translate("es", "vault.copiedClipboard", { label: "Contraseña", seconds: 30 })).toContain("30 s");
    expect(translate("en", "vault.copiedClipboard", { label: "Password", seconds: 30 })).toContain("30 s");
    expect(translate("ca", "vault.newItem")).toBe("Nou element");
    expect(translate("en", "auth.unlockTitle")).toBe("Unlock vault");
    expect(detectBrowserLocale("ca-ES")).toBe("ca");
    expect(detectBrowserLocale("en-GB")).toBe("en");
    expect(detectBrowserLocale("es-ES")).toBe("es");
  });
});
