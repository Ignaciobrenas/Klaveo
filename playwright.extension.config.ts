// Configuracion Playwright dedicada para pruebas E2E reales de la extension Chrome MV3 compilada
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /extension\.spec\.ts/,
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
  },
});
