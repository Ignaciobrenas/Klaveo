// Prueba E2E real cargando la extension MV3 compilada en Chromium:
// registro Argon2id WASM, CRUD (Login+2FA, Tarjeta, Identidad), PIN cifrado, Opciones,
// menu inline Shadow DOM, proteccion honeypot, OTP multi-caja, relleno de tarjeta/identidad y banner Guardar
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";

const EXTENSION_PATH = path.resolve(process.cwd(), "apps/extension/.output/chrome-mv3");

function resolveChromiumExecutable(): string | undefined {
  const defaultPath = chromium.executablePath();
  if (fs.existsSync(defaultPath)) return defaultPath;

  const cacheDir = path.dirname(path.dirname(path.dirname(defaultPath)));
  if (!fs.existsSync(cacheDir)) return undefined;
  const dirs = fs
    .readdirSync(cacheDir)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort()
    .reverse();

  for (const dir of dirs) {
    const candidates = [
      path.join(cacheDir, dir, "chrome-win64", "chrome.exe"),
      path.join(cacheDir, dir, "chrome-win", "chrome.exe"),
      path.join(cacheDir, dir, "chrome-linux", "chrome"),
      path.join(cacheDir, dir, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  return undefined;
}

const FIXTURE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Klaveo Extension Live E2E Fixture</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 24px; }
      form { margin-bottom: 28px; padding: 16px; border: 1px solid #ccc; }
      input, select { display: block; margin: 8px 0; width: 260px; height: 32px; }
      .otp-grid { display: flex; gap: 6px; }
      .otp-grid input { width: 32px; height: 36px; text-align: center; }
    </style>
  </head>
  <body>
    <header>
      <input id="site-search" type="search" name="search" placeholder="Buscar en la web" />
    </header>

    <form id="login-form" action="#submitted">
      <label for="login-user">Correo corporativo</label>
      <input id="login-user" name="email" type="email" autocomplete="username" />
      <label for="login-pass">Contraseña</label>
      <input id="login-pass" name="password" type="password" autocomplete="current-password" />
      <button id="login-submit" type="submit">Entrar</button>
    </form>

    <form id="honeypot-form" action="#trap">
      <input id="trap-user" name="username" type="text" style="opacity: 0; width: 1px; height: 1px;" />
      <input id="trap-pass" name="password" type="password" style="display: none;" />
    </form>

    <form id="otp-form">
      <div class="otp-grid">
        <input id="otp-0" type="text" inputmode="numeric" maxlength="1" autocomplete="one-time-code" />
        <input id="otp-1" type="text" inputmode="numeric" maxlength="1" />
        <input id="otp-2" type="text" inputmode="numeric" maxlength="1" />
        <input id="otp-3" type="text" inputmode="numeric" maxlength="1" />
        <input id="otp-4" type="text" inputmode="numeric" maxlength="1" />
        <input id="otp-5" type="text" inputmode="numeric" maxlength="1" />
      </div>
    </form>

    <form id="card-form">
      <input id="card-name" name="cardholder" autocomplete="cc-name" placeholder="Titular" />
      <input id="card-num" name="cardnumber" autocomplete="cc-number" placeholder="Numero tarjeta" />
      <select id="card-month" name="exp-month" autocomplete="cc-exp-month">
        <option value="">Mes</option>
        <option value="09">09</option>
        <option value="12">12</option>
      </select>
      <input id="card-year" name="exp-year" autocomplete="cc-exp-year" maxlength="2" placeholder="YY" />
      <input id="card-cvv" name="cvv" autocomplete="cc-csc" placeholder="CVV" />
    </form>

    <form id="identity-form">
      <input id="id-first" name="fname" autocomplete="given-name" />
      <input id="id-last" name="lname" autocomplete="family-name" />
      <input id="id-mail" name="contact_email" type="email" autocomplete="email" />
      <input id="id-phone" name="phone" type="tel" autocomplete="tel" />
      <input id="id-company" name="company" autocomplete="organization" />
      <input id="id-addr" name="address" autocomplete="street-address" />
      <input id="id-city" name="city" autocomplete="address-level2" />
      <input id="id-zip" name="postal" autocomplete="postal-code" />
    </form>

    <script>
      document.getElementById("login-form").addEventListener("submit", (e) => {
        e.preventDefault();
      });
    </script>
  </body>
</html>`;

test.describe("Extension Klaveo MV3 — Verificacion E2E real en Chromium", () => {
  let server: http.Server;
  let fixtureUrl = "";

  test.beforeAll(async () => {
    expect(fs.existsSync(path.join(EXTENSION_PATH, "manifest.json"))).toBe(true);
    server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(FIXTURE_HTML);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    fixtureUrl = `http://127.0.0.1:${addr.port}/login`;
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test("flujo completo: boveda Argon2id, PIN, opciones, popup, menu inline, 2FA OTP, tarjeta, identidad y banner Guardar", async () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "klaveo-ext-e2e-"));
    const errors: string[] = [];

    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      executablePath: resolveChromiumExecutable(),
      args: [
        "--headless=new",
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        "--no-sandbox",
      ],
    });

    try {
      // 1. Obtener ID real de la extension desde su Service Worker MV3
      let [sw] = context.serviceWorkers();
      if (!sw) {
        sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
      }
      const extensionId = new URL(sw.url()).host;
      expect(extensionId.length).toBeGreaterThan(10);

      // 2. Abrir pagina web de prueba en una pestana activa
      const webPage = await context.newPage();
      webPage.on("pageerror", (err) => errors.push(`webPage: ${err.message}`));
      await webPage.goto(fixtureUrl, { waitUntil: "domcontentloaded" });

      // 3. Abrir popup real de la extension y crear boveda cifrada (Argon2id WASM + AES-256-GCM)
      const popup = await context.newPage();
      popup.on("pageerror", (err) => errors.push(`popup: ${err.message}`));
      await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: "networkidle" });

      await popup.getByRole("button", { name: "Crear cuenta" }).click();
      await popup.getByLabel("Correo electrónico").fill("e2e@klaveo.dev");
      await popup.getByLabel("Nombre").fill("Equipo E2E");
      await popup.getByLabel("Contraseña maestra").fill("Abeto-Esmeralda#92-Klaveo!");
      await popup.getByRole("button", { name: "Crear cuenta" }).click();

      // Verificar desbloqueo exitoso tras derivacion Argon2id WASM
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 20_000 });

      // 4. Crear acceso con URL del fixture + secreto TOTP 2FA
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByLabel("Nombre").fill("Portal Corporativo");
      await popup.getByLabel("Usuario o correo").fill("admin@klaveo.dev");
      await popup.getByLabel("Contraseña", { exact: true }).fill("ClaveSuperSegura!2026");
      await popup.locator('input[placeholder="https://..."]').first().fill(fixtureUrl);
      await popup.getByLabel("2FA TOTP (Base32 / otpauth://)").fill("JBSWY3DPEHPK3PXP");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Portal Corporativo").first()).toBeVisible();

      // 5. Crear Tarjeta de pago
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByRole("button", { name: "Tarjeta" }).click();
      await popup.getByLabel("Nombre").fill("Visa Empresa");
      await popup.getByLabel("Titular").fill("Ignacio Brenas");
      await popup.getByLabel("Número de tarjeta").fill("4532015112830366");
      await popup.getByLabel("Mes").fill("09");
      await popup.getByLabel("Año").fill("2028");
      await popup.getByLabel("CVV").fill("731");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Visa Empresa").first()).toBeVisible();

      // 6. Crear Identidad personal
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByRole("button", { name: "Ident." }).click();
      await popup.getByLabel("Nombre", { exact: true }).first().fill("Perfil Fiscal");
      await popup.getByLabel("Nombre", { exact: true }).nth(1).fill("Ignacio");
      await popup.getByLabel("Apellidos").fill("Brenas");
      await popup.getByLabel("Correo electrónico").fill("ignacio@klaveo.dev");
      await popup.getByLabel("Teléfono").fill("+34600112233");
      await popup.getByLabel("Empresa").fill("Klaveo SL");
      await popup.getByLabel("Dirección").fill("Calle Mayor 42");
      await popup.getByLabel("Ciudad").fill("Madrid");
      await popup.getByLabel("Código postal").fill("28013");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Perfil Fiscal").first()).toBeVisible();

      // 7. Verificar pestana 2FA con codigo en vivo y vista previa de siguiente codigo
      await popup.getByRole("button", { name: "2FA" }).click();
      await expect(popup.getByText("Portal Corporativo")).toBeVisible();
      await expect(popup.getByText(/Siguiente: \d{3} \d{3}/)).toBeVisible();

      // 8. Verificar pestana Generador (contraseña + frase de paso)
      await popup.getByRole("button", { name: "Generador" }).click();
      await popup.getByRole("button", { name: "Frase de paso memorable" }).click();
      await expect(popup.getByText("Separador")).toBeVisible();

      // 9. Abrir Opciones: probar edicion parcial de URL sin crash y configurar PIN cifrado
      const optionsPage = await context.newPage();
      optionsPage.on("pageerror", (err) => errors.push(`options: ${err.message}`));
      await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, {
        waitUntil: "networkidle",
      });

      const urlInput = optionsPage.getByLabel("URL del servidor (HTTPS)");
      await urlInput.fill("invalid-url-draft");
      await optionsPage.getByRole("button", { name: "Guardar URL" }).click();
      await expect(optionsPage.getByText("Introduce una URL de servidor válida.")).toBeVisible();
      await urlInput.fill("http://localhost:3000");

      // Activar PIN cifrado
      await optionsPage.getByText("Desbloqueo rápido con PIN").click();
      await optionsPage.getByLabel("Nuevo PIN (4–32 caracteres)").fill("246810");
      await optionsPage.getByLabel("Confirmar PIN").fill("246810");
      await optionsPage.getByRole("button", { name: "Guardar PIN" }).click();
      await expect(optionsPage.getByText(/PIN cifrado activado/)).toBeVisible({ timeout: 10_000 });
      await optionsPage.close();

      // 10. Bloquear la boveda y verificar desbloqueo con PIN (intento fallido + intento correcto)
      await popup.getByRole("button", { name: "Bloquear bóveda" }).click();
      await expect(popup.getByLabel("PIN de desbloqueo")).toBeVisible();

      await popup.getByLabel("PIN de desbloqueo").fill("000000");
      await popup.getByRole("button", { name: "Desbloquear", exact: true }).click();
      await expect(popup.getByText(/Quedan 4 intento/)).toBeVisible({ timeout: 10_000 });

      await popup.getByLabel("PIN de desbloqueo").fill("246810");
      await popup.getByRole("button", { name: "Desbloquear", exact: true }).click();
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 10_000 });

      // 11. Volver a la pestana web y probar menu inline Shadow DOM + proteccion honeypot + buscador intacto
      await webPage.bringToFront();
      await webPage.locator("#login-user").focus();

      // Clic en el boton inline de Klaveo dentro del Shadow DOM del trigger
      await webPage.evaluate(() => {
        const hosts = Array.from(document.documentElement.children).filter((el) => el.shadowRoot);
        for (const h of hosts) {
          const btn = h.shadowRoot?.querySelector<HTMLButtonElement>('button[aria-label="Rellenar con Klaveo"]');
          if (btn && btn.style.display !== "none") {
            btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            return true;
          }
        }
        return false;
      });

      // Esperar popover Shadow DOM y hacer clic en la coincidencia "Portal Corporativo"
      await expect
        .poll(async () =>
          webPage.evaluate(() => {
            const pop = document.getElementById("klaveo-inline-popover");
            return pop?.shadowRoot?.textContent ?? "";
          }),
        )
        .toContain("Portal Corporativo");

      await webPage.evaluate(() => {
        const pop = document.getElementById("klaveo-inline-popover");
        const btn = pop?.shadowRoot?.querySelector<HTMLButtonElement>("button");
        btn?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      });

      // Verificar autorrelleno exacto y proteccion de honeypot/buscador
      await expect(webPage.locator("#login-user")).toHaveValue("admin@klaveo.dev");
      await expect(webPage.locator("#login-pass")).toHaveValue("ClaveSuperSegura!2026");
      await expect(webPage.locator("#site-search")).toHaveValue("");
      await expect(webPage.locator("#trap-user")).toHaveValue("");
      await expect(webPage.locator("#trap-pass")).toHaveValue("");

      // 12. Verificar relleno de 6 cajas OTP multi-caja desde la extension
      await expect
        .poll(async () => {
          const digits = await webPage.evaluate(() =>
            [0, 1, 2, 3, 4, 5].map((i) => (document.getElementById(`otp-${i}`) as HTMLInputElement).value),
          );
          return digits.join("");
        })
        .toMatch(/^\d{6}$/);

      // 13. Probar relleno de Tarjeta e Identidad enviando FILL_ACTIVE_TAB desde el popup hacia webPage
      const fillResults = await popup.evaluate(async () => {
        const listRes = (await chrome.runtime.sendMessage({ type: "GET_ALL_ITEMS" })) as {
          items: Array<{ id: string; type: string }>;
        };
        const card = listRes.items.find((i) => i.type === "card");
        const identity = listRes.items.find((i) => i.type === "identity");
        return { cardId: card?.id, identityId: identity?.id };
      });

      await webPage.bringToFront();
      await popup.evaluate(async (id) => {
        await chrome.runtime.sendMessage({ type: "FILL_ACTIVE_TAB", entryId: id });
      }, fillResults.cardId);

      await expect(webPage.locator("#card-name")).toHaveValue("Ignacio Brenas");
      await expect(webPage.locator("#card-num")).toHaveValue("4532015112830366");
      await expect(webPage.locator("#card-month")).toHaveValue("09");
      await expect(webPage.locator("#card-year")).toHaveValue("28");
      await expect(webPage.locator("#card-cvv")).toHaveValue("731");

      await webPage.bringToFront();
      await popup.evaluate(async (id) => {
        await chrome.runtime.sendMessage({ type: "FILL_ACTIVE_TAB", entryId: id });
      }, fillResults.identityId);

      await expect(webPage.locator("#id-first")).toHaveValue("Ignacio");
      await expect(webPage.locator("#id-last")).toHaveValue("Brenas");
      await expect(webPage.locator("#id-mail")).toHaveValue("ignacio@klaveo.dev");
      await expect(webPage.locator("#id-phone")).toHaveValue("+34600112233");
      await expect(webPage.locator("#id-company")).toHaveValue("Klaveo SL");
      await expect(webPage.locator("#id-addr")).toHaveValue("Calle Mayor 42");
      await expect(webPage.locator("#id-city")).toHaveValue("Madrid");
      await expect(webPage.locator("#id-zip")).toHaveValue("28013");

      // 14. Probar deteccion de guardado de credencial nueva y aparicion del banner Shadow DOM
      await webPage.bringToFront();
      await webPage.locator("#login-user").fill("nuevo@klaveo.dev");
      await webPage.locator("#login-pass").fill("NuevaClave!9876");
      await webPage.locator("#login-submit").click();

      await expect
        .poll(async () =>
          webPage.evaluate(() => {
            const banner = document.getElementById("klaveo-save-banner");
            return banner?.shadowRoot?.textContent ?? "";
          }),
        )
        .toContain("¿Guardar este acceso en Klaveo?");

      // Cero errores no controlados en ninguna pagina de la extension
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
