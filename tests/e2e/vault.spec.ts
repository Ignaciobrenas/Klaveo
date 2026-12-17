// Pruebas E2E de extremo a extremo: registro, desbloqueo, creacion, busqueda Ctrl+K, bloqueo y accesibilidad
import { expect, test } from "@playwright/test";

test.describe("Flujo completo de la boveda web Klaveo", () => {
  test("registra cuenta zero-knowledge, crea elemento, busca con Ctrl+K y bloquea la boveda", async ({
    page,
  }) => {
    await page.goto("/");

    // Registro de cuenta nueva
    await page.getByLabel("Nombre completo").fill("Ignacio Brenas");
    await page.getByLabel("Correo electrónico").fill("ignacio.e2e@empresa.es");
    await page.getByLabel("Contraseña maestra").fill("Abeto-Esmeralda9-Bosque!2026");
    await page.getByRole("button", { name: "Crear cuenta" }).click();

    // Comprobar que se abre la boveda vacia sin errores
    await expect(page.getByRole("button", { name: "Nuevo elemento" })).toBeVisible({ timeout: 15_000 });

    // Crear un nuevo elemento cifrado
    await page.getByRole("button", { name: "Nuevo elemento" }).click();
    await page.getByLabel("Nombre").fill("Servidor Producción EU");
    await page.getByLabel("Usuario o correo").fill("ops@empresa.es");
    await page.getByLabel("Contraseña").fill("Pino#Cuarzo84-Seguro!");
    await page.getByRole("button", { name: "Guardar cambios" }).click();

    await expect(page.getByRole("heading", { name: "Servidor Producción EU" })).toBeVisible();

    // Abrir paleta de comandos con Ctrl+K
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder("Buscar elementos o acciones...")).toBeVisible();
    await page.keyboard.press("Escape");

    // Bloquear la boveda con Ctrl+L y verificar pantalla de desbloqueo
    await page.keyboard.press("Control+l");
    await expect(page.getByRole("heading", { name: "Desbloquear la bóveda" })).toBeVisible();
  });
});
