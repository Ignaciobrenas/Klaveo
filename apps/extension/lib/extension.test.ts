// Pruebas unitarias exhaustivas de la extension Klaveo:
// almacenamiento MV3, ajustes, PIN cifrado PBKDF2+AES-GCM, captura 2FA y coincidencia de URIs
import { describe, expect, it } from "vitest";
import { parseAnyOtpAuthInput, randomBytes } from "@klaveo/crypto";
import { isInsecureUrl, matchUri, migrateExtensionSettings } from "@klaveo/shared";
import {
  generatePlusEmailAlias,
  generateRandomHandle,
  isUrlExcluded,
  normalizeExcludedDomain,
  sortEntriesByUsage,
} from "./domain-utils.js";
import { LOCAL_STORAGE_KEYS, SESSION_STORAGE_KEYS } from "./messages.js";
import {
  PIN_MAX_ATTEMPTS,
  unwrapUserKeyWithPin,
  validatePinFormat,
  wrapUserKeyWithPin,
} from "./pin.js";
import { extractOtpUrisFromText } from "./qr-capture.js";

describe("Extension Klaveo — Constantes y ajustes MV3", () => {
  it("define claves completamente disjuntas para almacenamiento de sesion y local cifrado", () => {
    const sessionValues = Object.values(SESSION_STORAGE_KEYS);
    const localValues = Object.values(LOCAL_STORAGE_KEYS);
    const all = [...sessionValues, ...localValues];
    expect(new Set(all).size).toBe(all.length);
    expect(LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT).toContain("encrypted");
    expect(LOCAL_STORAGE_KEYS.PIN_RECORD).toContain("pin");
    expect(SESSION_STORAGE_KEYS.TAB_CYCLE_STATE).toContain("session");
  });

  it("normaliza y migra ajustes de extension manteniendo valores por defecto seguros", () => {
    const settings = migrateExtensionSettings({
      lockTimeoutMinutes: 5,
      copyTotpAfterAutofill: true,
      timeoutAction: "logout",
    });
    expect(settings.lockTimeoutMinutes).toBe(5);
    expect(settings.timeoutAction).toBe("logout");
    expect(settings.autofillOnPageLoad).toBe(false);
    expect(settings.offerSaveAndUpdate).toBe(true);
    expect(settings.defaultUriMatch).toBe("domain");
    expect(settings.serverUrl).toBe("http://localhost:3000");
    expect(settings.clipboardClearSeconds).toBe(30);
  });

  it("rechaza URLs invalidas en ajustes mediante validacion estricta", () => {
    expect(() => migrateExtensionSettings({ serverUrl: "not-a-valid-url" })).toThrow();
  });
});

describe("Extension Klaveo — Desbloqueo rapido con PIN cifrado (PBKDF2 + AES-256-GCM)", () => {
  it("valida longitudes de PIN permitidas (4 a 32 caracteres)", () => {
    expect(PIN_MAX_ATTEMPTS).toBe(5);
    expect(validatePinFormat("")).toBe(false);
    expect(validatePinFormat("123")).toBe(false);
    expect(validatePinFormat("   ")).toBe(false);
    expect(validatePinFormat("1234")).toBe(true);
    expect(validatePinFormat("mi-pin-seguro-2026")).toBe(true);
    expect(validatePinFormat("a".repeat(33))).toBe(false);
  });

  it("envuelve y desenvuelve correctamente la userKey de 256 bits con un PIN valido", async () => {
    const rawKey = randomBytes(32);
    const userId = "user-test-123";
    const record = await wrapUserKeyWithPin(userId, "482910", rawKey);

    expect(record.version).toBe(1);
    expect(record.userId).toBe(userId);
    expect(record.failedAttempts).toBe(0);
    expect(record.iterations).toBeGreaterThanOrEqual(250_000);

    const unwrapped = await unwrapUserKeyWithPin(record, "482910");
    expect(Array.from(unwrapped)).toEqual(Array.from(rawKey));
  });

  it("produce sales e IVs unicos en cada envoltura para el mismo PIN", async () => {
    const rawKey = randomBytes(32);
    const r1 = await wrapUserKeyWithPin("u1", "998877", rawKey);
    const r2 = await wrapUserKeyWithPin("u1", "998877", rawKey);
    expect(r1.saltB64).not.toBe(r2.saltB64);
    expect(r1.ivB64).not.toBe(r2.ivB64);
    expect(r1.ciphertextB64).not.toBe(r2.ciphertextB64);
  });

  it("rechaza un PIN incorrecto o manipulacion de AAD/userId", async () => {
    const rawKey = randomBytes(32);
    const record = await wrapUserKeyWithPin("user-a", "246810", rawKey);

    await expect(unwrapUserKeyWithPin(record, "000000")).rejects.toThrow();
    await expect(
      unwrapUserKeyWithPin({ ...record, userId: "user-b" }, "246810"),
    ).rejects.toThrow();
  });
});

describe("Extension Klaveo — Captura local de codigos QR 2FA", () => {
  it("extrae URIs otpauth y otpauth-migration de texto decodificado por QR", () => {
    const sample =
      "otpauth://totp/GitHub:usuario%40ejemplo.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub";
    const uris = extractOtpUrisFromText(`QR detectado: (${sample}).`);
    expect(uris).toEqual([sample]);

    const accounts = parseAnyOtpAuthInput(uris[0]!);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.issuer).toBe("GitHub");
    expect(accounts[0]?.secret).toBe("JBSWY3DPEHPK3PXP");
  });

  it("deduplica multiples apariciones y acepta lotes otpauth-migration", () => {
    const mig = "otpauth-migration://offline?data=CjEKCkhlbGxvIUFBQUE=";
    const uris = extractOtpUrisFromText(`${mig} y repetido ${mig}`);
    expect(uris).toEqual([mig]);
  });

  it("descarta contenido sin prefijo otpauth valido", () => {
    expect(extractOtpUrisFromText("https://klaveo.dev/login")).toEqual([]);
    expect(extractOtpUrisFromText("javascript:alert(1)")).toEqual([]);
  });
});

describe("Extension Klaveo — Coincidencia segura de URIs y aviso HTTP", () => {
  it("aisla dominios de sufijos publicos privados y protege contra esquemas peligrosos", () => {
    expect(matchUri("https://app.klaveo.dev/login", "https://vault.klaveo.dev", "domain")).toBe(true);
    expect(matchUri("https://alice.github.io", "https://bob.github.io", "domain")).toBe(false);
    expect(matchUri("https://klaveo.dev", "javascript:alert(1)", "domain")).toBe(false);
    expect(matchUri("https://klaveo.dev", "https://klaveo.dev/login", "never")).toBe(false);
  });

  it("detecta URLs HTTP inseguras excluyendo localhost", () => {
    expect(isInsecureUrl("http://banco-falso.com/login")).toBe(true);
    expect(isInsecureUrl("https://banco-seguro.com/login")).toBe(false);
    expect(isInsecureUrl("http://localhost:3000/login")).toBe(false);
    expect(isInsecureUrl("http://127.0.0.1:8080/login")).toBe(false);
  });
});

describe("Extension Klaveo — Dominios excluidos, alias y orden por uso", () => {
  it("normaliza dominios y evalua subdominios excluidos", () => {
    expect(normalizeExcludedDomain("https://www.Intranet.Empresa.es:8443/login")).toBe(
      "intranet.empresa.es",
    );
    expect(normalizeExcludedDomain("not a domain")).toBeNull();
    expect(isUrlExcluded("https://admin.empresa.es/panel", ["empresa.es"])).toBe(true);
    expect(isUrlExcluded("https://otraempresa.es/panel", ["empresa.es"])).toBe(false);
  });

  it("genera alias +sitio y usuarios aleatorios validos", () => {
    const alias = generatePlusEmailAlias("ignacio@klaveo.dev", "https://github.com/signup");
    expect(alias).toMatch(/^ignacio\+github\d{3}@klaveo\.dev$/);
    const handle = generateRandomHandle();
    expect(handle).toMatch(/^[a-z]+\.[a-z]+\d{2}$/);
  });

  it("ordena priorizando uso reciente, luego favoritos y orden alfabetico", () => {
    const entries = [
      { id: "c", favorite: false, data: { name: "Zeta" } },
      { id: "a", favorite: true, data: { name: "Beta" } },
      { id: "b", favorite: false, data: { name: "Alfa" } },
    ];
    const sorted = sortEntriesByUsage(entries, { c: 1700000000000 });
    expect(sorted.map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
});
