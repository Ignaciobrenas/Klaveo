// Pruebas unitarias de utilidades de la extension (mensajeria, ajustes y extraccion de URIs 2FA)
import { describe, expect, it } from "vitest";
import { parseAnyOtpAuthInput } from "@klaveo/crypto";
import { migrateExtensionSettings } from "@klaveo/shared";
import { LOCAL_STORAGE_KEYS, SESSION_STORAGE_KEYS } from "./messages.js";
import { extractOtpUrisFromText } from "./qr-capture.js";

describe("Extension Klaveo — Constantes, ajustes y captura 2FA", () => {
  it("define claves separadas para almacenamiento de sesion y local cifrado", () => {
    expect(SESSION_STORAGE_KEYS.UNLOCKED).not.toBe(LOCAL_STORAGE_KEYS.SETTINGS);
    expect(LOCAL_STORAGE_KEYS.ENCRYPTED_VAULT).toContain("encrypted");
    const settings = migrateExtensionSettings({ lockTimeoutMinutes: 5, copyTotpAfterAutofill: true });
    expect(settings.lockTimeoutMinutes).toBe(5);
    expect(settings.autofillOnPageLoad).toBe(false);
    expect(settings.defaultUriMatch).toBe("domain");
    expect(settings.serverUrl).toBe("http://localhost:3000");
  });

  it("extrae URIs otpauth y otpauth-migration de texto decodificado por QR", () => {
    const sample =
      "otpauth://totp/GitHub:usuario%40ejemplo.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub";
    const uris = extractOtpUrisFromText(`QR detectado: ${sample}`);
    expect(uris).toEqual([sample]);

    const accounts = parseAnyOtpAuthInput(uris[0]!);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.issuer).toBe("GitHub");
    expect(accounts[0]?.secret).toBe("JBSWY3DPEHPK3PXP");
  });

  it("descarta contenido sin prefijo otpauth valido", () => {
    expect(extractOtpUrisFromText("https://klaveo.dev/login")).toEqual([]);
  });
});
