// Pruebas E2E reales cargando la extension MV3 compilada en Chromium:
// 1. Flujo completo offline/UI, autorrelleno (login, Shadow DOM, OTP 6 cajas, tarjeta, identidad),
//    proteccion honeypot, PIN cifrado, Never-Save, salud, alias y auditoria responsive en todas las vistas.
// 2. Sincronizacion en vivo con la API real de Klaveo, test de conexion y vaciado de cola offline tras caida.
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium, expect, type Page, test } from "@playwright/test";

const EXTENSION_PATH = path.resolve(process.cwd(), "apps/extension/.output/chrome-mv3");
const API_SERVER_PATH = path.resolve(process.cwd(), "apps/api/dist/server.js");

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

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as { port: number };
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function waitForHttpReady(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "probe@klaveo.invalid" }),
      });
      if (res.ok || res.status === 400) return;
    } catch {
      // Esperar arranque del servidor
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`API Klaveo no respondio en ${url}`);
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Desbordamiento horizontal detectado en ${label} (${metrics.scrollWidth}px > ${metrics.clientWidth}px)`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

const FIXTURE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Klaveo Extension Live E2E Fixture</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 24px; }
      form { margin-bottom: 24px; padding: 14px; border: 1px solid #ccc; }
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

const SHADOW_DOM_HTML = `<!doctype html>
<html lang="es">
  <head><meta charset="UTF-8" /><title>Shadow DOM Login</title></head>
  <body style="padding:24px;">
    <div id="shadow-host"></div>
    <script>
      const host = document.getElementById("shadow-host");
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = \`
        <form id="sh-form">
          <input id="sh-user" type="email" autocomplete="username" style="width:240px;height:32px;display:block;margin-bottom:8px;" />
          <input id="sh-pass" type="password" autocomplete="current-password" style="width:240px;height:32px;display:block;" />
        </form>
      \`;
    </script>
  </body>
</html>`;

test.describe("Extension Klaveo MV3 — Verificacion E2E real en Chromium", () => {
  let server: http.Server;
  let fixtureUrl = "";
  let shadowUrl = "";

  test.beforeAll(async () => {
    expect(fs.existsSync(path.join(EXTENSION_PATH, "manifest.json"))).toBe(true);
    server = http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(req.url?.includes("shadow") ? SHADOW_DOM_HTML : FIXTURE_HTML);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    fixtureUrl = `http://127.0.0.1:${addr.port}/login`;
    shadowUrl = `http://127.0.0.1:${addr.port}/shadow`;
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test("flujo completo + auditoria responsive en todas las vistas, Shadow DOM y exclusion Nunca aqui", async () => {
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
      let [sw] = context.serviceWorkers();
      if (!sw) {
        sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
      }
      const extensionId = new URL(sw.url()).host;

      const webPage = await context.newPage();
      webPage.on("pageerror", (err) => errors.push(`webPage: ${err.message}`));
      await webPage.goto(fixtureUrl, { waitUntil: "domcontentloaded" });

      // Abrir popup y verificar responsive en ancho Side Panel (320px), Popup (380px) y Popout (680px)
      const popup = await context.newPage();
      popup.on("pageerror", (err) => errors.push(`popup: ${err.message}`));
      await popup.setViewportSize({ width: 380, height: 600 });
      await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(popup, "Popup Auth 380px");

      await popup.setViewportSize({ width: 320, height: 600 });
      await assertNoHorizontalOverflow(popup, "SidePanel Auth 320px");
      await popup.setViewportSize({ width: 380, height: 600 });

      // Registro Argon2id WASM
      await popup.getByRole("button", { name: "Crear cuenta" }).click();
      await popup.getByLabel("Correo electrónico").fill("e2e@klaveo.dev");
      await popup.getByLabel("Nombre").fill("Equipo E2E");
      await popup.getByLabel("Contraseña maestra").fill("Abeto-Esmeralda#92-Klaveo!");
      await popup.getByRole("button", { name: "Crear cuenta" }).click();
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 20_000 });

      // Crear acceso fuerte + 2FA
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByLabel("Nombre").fill("Portal Corporativo");
      await popup.getByLabel("Usuario o correo").fill("admin@klaveo.dev");
      await popup.getByLabel("Contraseña", { exact: true }).fill("ClaveSuperSegura!2026");
      await popup.locator('input[placeholder="https://..."]').first().fill(fixtureUrl);
      await popup.getByLabel("2FA TOTP (Base32 / otpauth://)").fill("JBSWY3DPEHPK3PXP");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Portal Corporativo").first()).toBeVisible();

      // Crear acceso debil para comprobar banner de salud de la boveda
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByLabel("Nombre").fill("Router Antiguo");
      await popup.getByLabel("Usuario o correo").fill("admin");
      await popup.getByLabel("Contraseña", { exact: true }).fill("1234");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText(/requieren revisión de seguridad/)).toBeVisible();

      // Crear Tarjeta y comprobar vista hardware
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByRole("button", { name: "Tarjeta" }).click();
      await popup.getByLabel("Nombre").fill("Visa Empresa");
      await popup.getByLabel("Titular").fill("Ignacio Brenas");
      await popup.getByLabel("Número de tarjeta").fill("4532015112830366");
      await popup.getByLabel("Mes").fill("09");
      await popup.getByLabel("Año").fill("2028");
      await popup.getByLabel("CVV").fill("731");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await popup.getByText("Visa Empresa").first().click();
      await expect(popup.locator(".klaveo-vault-card")).toBeVisible();
      await assertNoHorizontalOverflow(popup, "Popup Card Detail 380px");
      await popup.getByRole("button", { name: "Volver" }).click();

      // Crear Identidad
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

      // Auditoria responsive en TODAS las pestanas del popup en 320px, 380px y 680px
      for (const vp of [
        { width: 320, height: 600, tag: "SidePanel-320" },
        { width: 380, height: 600, tag: "Popup-380" },
        { width: 680, height: 760, tag: "Popout-680" },
      ]) {
        await popup.setViewportSize({ width: vp.width, height: vp.height });
        await popup.getByRole("button", { name: "Bóveda", exact: true }).click();
        await assertNoHorizontalOverflow(popup, `${vp.tag} Vault`);
        await popup.getByRole("button", { name: "2FA", exact: true }).click();
        await expect(popup.getByText(/Siguiente: \d{3} \d{3}/)).toBeVisible();
        await assertNoHorizontalOverflow(popup, `${vp.tag} 2FA`);
        await popup.getByRole("button", { name: "Generador", exact: true }).click();
        await assertNoHorizontalOverflow(popup, `${vp.tag} Generator`);
        await popup.getByRole("button", { name: "Ajustes", exact: true }).click();
        await assertNoHorizontalOverflow(popup, `${vp.tag} Settings`);
      }

      // Verificar los 3 modos del generador (Contraseña, Frase, Alias)
      await popup.setViewportSize({ width: 380, height: 600 });
      await popup.getByRole("button", { name: "Generador" }).click();
      await popup.getByRole("button", { name: "Frase" }).click();
      await expect(popup.getByText("Separador")).toBeVisible();
      await popup.getByRole("button", { name: "Alias" }).click();
      await expect(popup.getByText(/e2e\+[a-z0-9]+@klaveo\.dev/)).toBeVisible();

      // Abrir Opciones: verificar responsive movil (420px) + escritorio (1280px), tema claro, URL y PIN
      const optionsPage = await context.newPage();
      optionsPage.on("pageerror", (err) => errors.push(`options: ${err.message}`));
      await optionsPage.setViewportSize({ width: 420, height: 800 });
      await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, {
        waitUntil: "networkidle",
      });
      await assertNoHorizontalOverflow(optionsPage, "Options Mobile 420px");

      await optionsPage.setViewportSize({ width: 1280, height: 800 });
      await assertNoHorizontalOverflow(optionsPage, "Options Desktop 1280px");

      // Comprobar tema claro sin desbordamiento
      await optionsPage.getByTitle("Claro").first().click();
      await assertNoHorizontalOverflow(optionsPage, "Options Light 1280px");
      await optionsPage.getByTitle("Oscuro").first().click();

      const urlInput = optionsPage.getByLabel("URL del servidor (HTTPS)");
      await urlInput.fill("invalid-url-draft");
      await optionsPage.getByRole("button", { name: "Guardar URL" }).click();
      await expect(optionsPage.getByText("Introduce una URL de servidor válida.")).toBeVisible();
      await urlInput.fill("http://localhost:3000");

      await optionsPage.getByText("Desbloqueo rápido con PIN").click();
      await optionsPage.getByLabel("Nuevo PIN (4–32 caracteres)").fill("246810");
      await optionsPage.getByLabel("Confirmar PIN").fill("246810");
      await optionsPage.getByRole("button", { name: "Guardar PIN" }).click();
      await expect(optionsPage.getByText(/PIN cifrado activado/)).toBeVisible({ timeout: 10_000 });

      // Bloquear y desbloquear con PIN
      await popup.getByRole("button", { name: "Bloquear bóveda" }).click();
      await expect(popup.getByLabel("PIN de desbloqueo")).toBeVisible();
      await popup.getByLabel("PIN de desbloqueo").fill("000000");
      await popup.getByRole("button", { name: "Desbloquear", exact: true }).click();
      await expect(popup.getByText(/Quedan 4 intento/)).toBeVisible({ timeout: 10_000 });
      await popup.getByLabel("PIN de desbloqueo").fill("246810");
      await popup.getByRole("button", { name: "Desbloquear", exact: true }).click();
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 10_000 });

      // Menu inline Shadow DOM + proteccion honeypot/buscador + OTP multi-caja
      await webPage.bringToFront();
      await webPage.locator("#login-user").focus();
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

      await expect
        .poll(async () =>
          webPage.evaluate(() => document.getElementById("klaveo-inline-popover")?.shadowRoot?.textContent ?? ""),
        )
        .toContain("Portal Corporativo");

      await webPage.evaluate(() => {
        const btn = document
          .getElementById("klaveo-inline-popover")
          ?.shadowRoot?.querySelector<HTMLButtonElement>("button");
        btn?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      });

      await expect(webPage.locator("#login-user")).toHaveValue("admin@klaveo.dev");
      await expect(webPage.locator("#login-pass")).toHaveValue("ClaveSuperSegura!2026");
      await expect(webPage.locator("#site-search")).toHaveValue("");
      await expect(webPage.locator("#trap-user")).toHaveValue("");
      await expect(webPage.locator("#trap-pass")).toHaveValue("");
      await expect
        .poll(async () =>
          webPage.evaluate(() =>
            [0, 1, 2, 3, 4, 5].map((i) => (document.getElementById(`otp-${i}`) as HTMLInputElement).value).join(""),
          ),
        )
        .toMatch(/^\d{6}$/);

      // Tarjeta e Identidad
      const ids = await popup.evaluate(async () => {
        const listRes = (await chrome.runtime.sendMessage({ type: "GET_ALL_ITEMS" })) as {
          items: Array<{ id: string; type: string; data: { name: string } }>;
        };
        return {
          loginId: listRes.items.find((i) => i.data.name === "Portal Corporativo")?.id,
          cardId: listRes.items.find((i) => i.type === "card")?.id,
          identityId: listRes.items.find((i) => i.type === "identity")?.id,
        };
      });

      await webPage.bringToFront();
      await popup.evaluate(async (id) => {
        await chrome.runtime.sendMessage({ type: "FILL_ACTIVE_TAB", entryId: id });
      }, ids.cardId);
      await expect(webPage.locator("#card-name")).toHaveValue("Ignacio Brenas");
      await expect(webPage.locator("#card-month")).toHaveValue("09");
      await expect(webPage.locator("#card-year")).toHaveValue("28");
      await expect(webPage.locator("#card-cvv")).toHaveValue("731");

      await webPage.bringToFront();
      await popup.evaluate(async (id) => {
        await chrome.runtime.sendMessage({ type: "FILL_ACTIVE_TAB", entryId: id });
      }, ids.identityId);
      await expect(webPage.locator("#id-first")).toHaveValue("Ignacio");
      await expect(webPage.locator("#id-mail")).toHaveValue("ignacio@klaveo.dev");
      await expect(webPage.locator("#id-zip")).toHaveValue("28013");

      // Banner Guardar -> probar boton "Nunca aqui" y verificar que el dominio aparece en Opciones
      await webPage.bringToFront();
      await webPage.locator("#login-user").fill("nuevo@klaveo.dev");
      await webPage.locator("#login-pass").fill("NuevaClave!9876");
      await webPage.locator("#login-submit").click();
      await expect
        .poll(async () =>
          webPage.evaluate(() => document.getElementById("klaveo-save-banner")?.shadowRoot?.textContent ?? ""),
        )
        .toContain("Nunca aquí");

      await webPage.evaluate(() => {
        const buttons = Array.from(
          document.getElementById("klaveo-save-banner")?.shadowRoot?.querySelectorAll("button") ?? [],
        );
        buttons.find((b) => b.textContent?.includes("Nunca aquí"))?.click();
      });

      await optionsPage.bringToFront();
      await optionsPage.getByRole("button", { name: "Actualizar estado" }).click();
      await expect(optionsPage.getByText("127.0.0.1")).toBeVisible();
      await optionsPage.close();

      // Probar autorrelleno en pagina con formulario dentro de Shadow DOM abierto
      await webPage.bringToFront();
      await webPage.goto(shadowUrl, { waitUntil: "domcontentloaded" });
      await popup.evaluate(async (id) => {
        await chrome.runtime.sendMessage({ type: "FILL_ACTIVE_TAB", entryId: id });
      }, ids.loginId);
      await expect
        .poll(async () =>
          webPage.evaluate(() => {
            const root = document.getElementById("shadow-host")?.shadowRoot;
            return {
              u: root?.querySelector<HTMLInputElement>("#sh-user")?.value ?? "",
              p: root?.querySelector<HTMLInputElement>("#sh-pass")?.value ?? "",
            };
          }),
        )
        .toEqual({ u: "admin@klaveo.dev", p: "ClaveSuperSegura!2026" });

      expect(errors).toEqual([]);
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test("sincronizacion real contra API Klaveo en vivo + cola offline tras caida del servidor", async () => {
    expect(fs.existsSync(API_SERVER_PATH)).toBe(true);
    const apiPort = await getFreePort();
    const apiUrl = `http://127.0.0.1:${apiPort}`;
    const apiWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), "klaveo-api-e2e-"));
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "klaveo-ext-sync-e2e-"));
    let apiProc: ChildProcess | null = null;

    const startApi = async () => {
      apiProc = spawn(process.execPath, [API_SERVER_PATH], {
        cwd: apiWorkDir,
        env: {
          ...process.env,
          NODE_ENV: "development",
          PORT: String(apiPort),
          HOST: "127.0.0.1",
          DATABASE_URL: "",
          JWT_SECRET: "klaveo-e2e-test-jwt-secret-32chars-minimum!!",
          SALT_PEPPER: "klaveo-e2e-test-pepper-32chars-minimum!!",
        },
        stdio: "ignore",
      });
      await waitForHttpReady(`${apiUrl}/v1/auth/prelogin`);
    };

    const stopApi = async () => {
      if (!apiProc) return;
      const proc = apiProc;
      apiProc = null;
      await new Promise<void>((resolve) => {
        proc.once("exit", () => resolve());
        proc.kill("SIGTERM");
        setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            // Ya finalizado
          }
          resolve();
        }, 2000);
      });
    };

    await startApi();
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
      let [sw] = context.serviceWorkers();
      if (!sw) {
        sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
      }
      const extensionId = new URL(sw.url()).host;

      // 1. Probar conexion real desde Opciones
      const optionsPage = await context.newPage();
      await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, {
        waitUntil: "networkidle",
      });
      await optionsPage.getByLabel("URL del servidor (HTTPS)").fill(apiUrl);
      await optionsPage.getByRole("button", { name: "Probar" }).click();
      await expect(optionsPage.getByText(/Conexión correcta/)).toBeVisible({ timeout: 10_000 });
      await optionsPage.getByRole("button", { name: "Guardar URL" }).click();
      await optionsPage.close();

      // 2. Registrar cuenta real conectada contra la API Klaveo
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: "networkidle" });
      await popup.getByRole("button", { name: "Crear cuenta" }).click();
      await popup.getByLabel("Correo electrónico").fill("sync.e2e@klaveo.dev");
      await popup.getByLabel("Nombre").fill("Sync E2E");
      await popup.getByLabel("Contraseña maestra").fill("Abeto-Sync-2026!#Klaveo");
      await popup.getByRole("button", { name: "Crear cuenta" }).click();
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 20_000 });

      await popup.getByRole("button", { name: "Ajustes" }).click();
      await expect(popup.getByText("Conectado · AES-256-GCM v2")).toBeVisible();

      // 3. Crear entrada online (se sincroniza inmediatamente)
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByLabel("Nombre").fill("GitHub Online");
      await popup.getByLabel("Usuario o correo").fill("dev@klaveo.dev");
      await popup.getByLabel("Contraseña", { exact: true }).fill("OnlinePass#2026!");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Cambios guardados y cifrados.")).toBeVisible({ timeout: 10_000 });
      await expect(popup.getByText(/pendiente\(s\)/)).toHaveCount(0);

      // 4. Simular caida del servidor y crear una entrada offline
      await stopApi();
      await popup.getByRole("button", { name: "Nuevo elemento" }).click();
      await popup.getByLabel("Nombre").fill("AWS Offline Queue");
      await popup.getByLabel("Usuario o correo").fill("aws@klaveo.dev");
      await popup.getByLabel("Contraseña", { exact: true }).fill("OfflinePass#2026!");
      await popup.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(popup.getByText("Cambios guardados y cifrados.")).toBeVisible({ timeout: 10_000 });

      await popup.getByRole("button", { name: "Ajustes", exact: true }).click();
      await expect(popup.getByText("1 pendiente(s)")).toBeVisible();

      // 5. Levantar de nuevo la API y sincronizar para vaciar la cola offline
      await startApi();
      await popup.getByRole("button", { name: "Sincronizar bóveda ahora" }).click();
      await expect(popup.getByText("Bóveda sincronizada.")).toBeVisible({ timeout: 10_000 });
      await expect(popup.getByText("1 pendiente(s)")).toHaveCount(0);

      // 6. Cerrar sesion local, volver a iniciar sesion contra la API y comprobar que AMBAS entradas cifradas bajan del servidor
      await popup.getByRole("button", { name: "Cerrar sesión" }).click();
      await popup.getByLabel("Correo electrónico").fill("sync.e2e@klaveo.dev");
      await popup.getByLabel("Contraseña maestra").fill("Abeto-Sync-2026!#Klaveo");
      await popup.getByRole("button", { name: "Iniciar sesión" }).click();
      await expect(popup.getByPlaceholder("Buscar en la bóveda...")).toBeVisible({ timeout: 20_000 });
      await expect(popup.getByText("GitHub Online").first()).toBeVisible();
      await expect(popup.getByText("AWS Offline Queue").first()).toBeVisible();
    } finally {
      await context.close();
      await stopApi();
      fs.rmSync(userDataDir, { recursive: true, force: true });
      fs.rmSync(apiWorkDir, { recursive: true, force: true });
    }
  });
});
