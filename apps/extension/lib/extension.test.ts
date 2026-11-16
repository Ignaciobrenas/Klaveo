// Pruebas unitarias de utilidades de la extension (coincidencia de mensajes y configuracion)
import { describe, expect, it } from "vitest";
import { migrateExtensionSettings } from "@klaveo/shared";
import { LOCAL_STORAGE_KEYS, SESSION_STORAGE_KEYS } from "./messages.js";

describe("Extension Klaveo — Constantes y ajustes", () => {
  it("define claves separadas para almacenamiento de sesion y local", () => {
    expect(SESSION_STORAGE_KEYS.UNLOCKED).not.toBe(LOCAL_STORAGE_KEYS.SETTINGS);
    const settings = migrateExtensionSettings({ lockTimeoutMinutes: 5, copyTotpAfterAutofill: true });
    expect(settings.lockTimeoutMinutes).toBe(5);
    expect(settings.autofillOnPageLoad).toBe(false);
    expect(settings.defaultUriMatch).toBe("domain");
  });
});
