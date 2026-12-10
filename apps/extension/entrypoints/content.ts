// Content script con deteccion SPA (MutationObserver), Shadow DOM, autofill OTP multi-caja y captura QR 2FA
import { detectLoginFields, fillInputSafely, fillTotpCode } from "../lib/autofill";
import type { ExtensionMessage } from "../lib/messages";
import { scanPageForTwoFactorQr } from "../lib/qr-capture";

function showInlineToast(message: string): void {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;bottom:16px;right:16px;z-index:2147483647;font-family:system-ui,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });
  const box = document.createElement("div");
  box.textContent = message;
  box.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #264236;border-radius:12px;padding:10px 14px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.35);";
  shadow.appendChild(box);
  document.documentElement.appendChild(host);
  window.setTimeout(() => host.remove(), 3500);
}

function showSavePrompt(url: string, username: string, password: string): void {
  const existing = document.getElementById("klaveo-save-banner");
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = "klaveo-save-banner";
  host.style.cssText = "position:fixed;top:16px;right:16px;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });

  const container = document.createElement("div");
  container.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #264236;border-radius:14px;padding:14px 16px;width:300px;font-family:system-ui,sans-serif;font-size:13px;box-shadow:0 12px 32px rgba(0,0,0,.45);";

  const title = document.createElement("div");
  title.textContent = "Guardar acceso en Klaveo";
  title.style.cssText = "font-weight:600;margin-bottom:4px;";

  const desc = document.createElement("div");
  desc.textContent = `Guardar credencial para ${username} en este sitio?`;
  desc.style.cssText = "color:#93AB9D;margin-bottom:12px;font-size:12px;";

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;";

  const dismissBtn = document.createElement("button");
  dismissBtn.textContent = "Ahora no";
  dismissBtn.style.cssText =
    "background:#1B3228;color:#E4EEE8;border:1px solid #264236;border-radius:10px;padding:6px 10px;cursor:pointer;font-size:12px;";
  dismissBtn.addEventListener("click", () => host.remove());

  const saveBtn = document.createElement("button");
  saveBtn.textContent = "Guardar";
  saveBtn.style.cssText =
    "background:#2E8B62;color:#FFFFFF;border:none;border-radius:10px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:500;";
  saveBtn.addEventListener("click", async () => {
    await browser.runtime.sendMessage({
      type: "SAVE_DETECTED_LOGIN",
      url,
      username,
      password,
    } satisfies ExtensionMessage);
    host.remove();
    showInlineToast("Credencial guardada en Klaveo.");
  });

  actions.append(dismissBtn, saveBtn);
  container.append(title, desc, actions);
  shadow.appendChild(container);
  document.documentElement.appendChild(host);
}

export default defineContentScript({
  matches: ["https://*/*", "http://*/*"],
  runAt: "document_idle",
  main() {
    // Evitar ejecucion en iframes de origen distinto al principal
    if (window.top !== window.self) {
      try {
        void window.top?.location.origin;
      } catch {
        return;
      }
    }

    let scheduledScan = false;
    const scanAndAttach = () => {
      scheduledScan = false;
      const detected = detectLoginFields(document);
      if (detected.passwordInput && !detected.passwordInput.dataset["klaveoAttached"]) {
        detected.passwordInput.dataset["klaveoAttached"] = "1";
        const form = detected.passwordInput.form;
        if (form) {
          form.addEventListener("submit", () => {
            const username = detected.usernameInput?.value.trim() ?? "";
            const password = detected.passwordInput?.value ?? "";
            if (username && password) {
              showSavePrompt(window.location.href, username, password);
            }
          });
        }
      }
    };

    // Observar mutaciones en SPAs agrupando mediante requestAnimationFrame
    const observer = new MutationObserver(() => {
      if (!scheduledScan) {
        scheduledScan = true;
        window.requestAnimationFrame(scanAndAttach);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.requestAnimationFrame(scanAndAttach);

    // Recibir ordenes de autorrelleno, captura QR o notificaciones desde background/popup
    browser.runtime.onMessage.addListener(async (rawMsg: unknown) => {
      const msg = rawMsg as ExtensionMessage;
      if (msg.type === "SHOW_TOAST") {
        showInlineToast(msg.message);
        return { ok: true };
      }

      if (msg.type === "SCAN_PAGE_QR") {
        const uris = await scanPageForTwoFactorQr(document);
        return { uris };
      }

      if (msg.type === "FILL_TOTP_ONLY") {
        const filled = fillTotpCode(msg.code, document);
        if (filled) {
          showInlineToast("Código 2FA rellenado por Klaveo.");
        } else {
          if (navigator.clipboard) {
            void navigator.clipboard.writeText(msg.code).catch(() => undefined);
          }
          showInlineToast("No se detectó campo 2FA; código copiado al portapapeles.");
        }
        return { filled };
      }

      if (msg.type === "FILL_CREDENTIALS") {
        const fields = detectLoginFields(document);
        if (fields.usernameInput && msg.username) {
          fillInputSafely(fields.usernameInput, msg.username);
        }
        if (fields.passwordInput && msg.password) {
          fillInputSafely(fields.passwordInput, msg.password);
        }
        if (msg.totp) {
          fillTotpCode(msg.totp, document);
        }
        if (msg.totp && navigator.clipboard) {
          void navigator.clipboard.writeText(msg.totp).catch(() => undefined);
          showInlineToast("Credenciales rellenadas y código TOTP copiado.");
        } else {
          showInlineToast("Credenciales rellenadas por Klaveo.");
        }
        return { filled: true };
      }
      return undefined;
    });
  },
});
