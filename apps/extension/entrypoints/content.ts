// Content script con deteccion SPA, boton inline Shadow DOM en campos de login, autofill OTP multi-caja y captura QR 2FA
import { detectLoginFields, fillInputSafely, fillTotpCode } from "../lib/autofill";
import type { ExtensionMessage, InlineMatchSummary } from "../lib/messages";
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

let activeInlinePopover: HTMLElement | null = null;

function closeInlinePopover(): void {
  if (activeInlinePopover) {
    activeInlinePopover.remove();
    activeInlinePopover = null;
  }
}

/**
 * Muestra un popover flotante encapsulado en Shadow DOM bajo el campo enfocado para autorrellenar con un clic.
 */
async function openInlineAutofillPopover(anchorInput: HTMLInputElement): Promise<void> {
  closeInlinePopover();

  const res = (await browser.runtime.sendMessage({
    type: "GET_INLINE_MATCHES",
    url: window.location.href,
  } satisfies ExtensionMessage)) as {
    unlocked: boolean;
    enabled: boolean;
    matches: InlineMatchSummary[];
  };

  if (!res?.enabled) return;

  const rect = anchorInput.getBoundingClientRect();
  const host = document.createElement("div");
  host.id = "klaveo-inline-popover";
  host.style.cssText = `position:fixed;top:${Math.min(window.innerHeight - 180, rect.bottom + 6)}px;left:${Math.max(8, Math.min(window.innerWidth - 290, rect.left))}px;z-index:2147483647;`;
  const shadow = host.attachShadow({ mode: "open" });

  const panel = document.createElement("div");
  panel.style.cssText =
    "background:#12211B;color:#E4EEE8;border:1px solid #264236;border-radius:14px;padding:8px;width:276px;font-family:system-ui,sans-serif;font-size:13px;box-shadow:0 16px 40px rgba(0,0,0,.5);";

  const header = document.createElement("div");
  header.textContent = "Klaveo · Acceso rápido";
  header.style.cssText =
    "font-size:11px;font-weight:600;color:#62C497;padding:4px 8px 6px;border-bottom:1px solid #264236;margin-bottom:6px;";
  panel.appendChild(header);

  if (!res.unlocked) {
    const lockedMsg = document.createElement("div");
    lockedMsg.textContent = "Desbloquea Klaveo desde la barra del navegador para rellenar.";
    lockedMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;";
    panel.appendChild(lockedMsg);
  } else if (res.matches.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.textContent = "No hay accesos guardados para este sitio.";
    emptyMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;";
    panel.appendChild(emptyMsg);
  } else {
    for (const m of res.matches.slice(0, 5)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText =
        "display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;background:transparent;border:none;border-radius:10px;padding:7px 8px;color:#E4EEE8;cursor:pointer;text-align:left;";
      btn.addEventListener("mouseenter", () => {
        btn.style.background = "#1B3228";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "transparent";
      });

      const info = document.createElement("div");
      info.style.cssText = "min-width:0;flex:1;";

      const titleEl = document.createElement("div");
      titleEl.textContent = m.name;
      titleEl.style.cssText =
        "font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";

      const userEl = document.createElement("div");
      userEl.textContent = m.username;
      userEl.style.cssText =
        "font-size:11px;color:#93AB9D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";

      info.append(titleEl, userEl);
      btn.appendChild(info);

      if (m.hasTotp) {
        const tag = document.createElement("span");
        tag.textContent = "2FA";
        tag.style.cssText =
          "font-size:10px;font-weight:600;color:#62C497;background:#1B3228;border:1px solid #2E8B62;border-radius:999px;padding:1px 6px;";
        btn.appendChild(tag);
      }

      btn.addEventListener("click", async () => {
        await browser.runtime.sendMessage({
          type: "FILL_ACTIVE_TAB",
          entryId: m.id,
        } satisfies ExtensionMessage);
        closeInlinePopover();
      });

      panel.appendChild(btn);
    }
  }

  shadow.appendChild(panel);
  document.documentElement.appendChild(host);
  activeInlinePopover = host;
}

/**
 * Coloca un boton discreto de Klaveo sobre el borde derecho del campo de acceso para abrir el popover inline.
 */
function attachInlineTrigger(input: HTMLInputElement): void {
  if (input.dataset["klaveoInlineBound"]) return;
  input.dataset["klaveoInlineBound"] = "1";

  const triggerHost = document.createElement("div");
  triggerHost.style.cssText = "position:fixed;z-index:2147483646;pointer-events:auto;";
  const shadow = triggerHost.attachShadow({ mode: "open" });

  const btn = document.createElement("button");
  btn.type = "button";
  btn.title = "Rellenar con Klaveo";
  btn.setAttribute("aria-label", "Rellenar con Klaveo");
  btn.style.cssText =
    "display:none;align-items:center;justify-content:center;width:22px;height:22px;border-radius:7px;border:1px solid #2E8B62;background:#15271F;color:#62C497;cursor:pointer;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.3);";
  btn.innerHTML =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>';

  const positionTrigger = () => {
    const rect = input.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 18) {
      btn.style.display = "none";
      return;
    }
    triggerHost.style.top = `${rect.top + (rect.height - 22) / 2}px`;
    triggerHost.style.left = `${rect.right - 28}px`;
    btn.style.display = "flex";
  };

  input.addEventListener("focus", positionTrigger);
  btn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    void openInlineAutofillPopover(input);
  });

  shadow.appendChild(btn);
  document.documentElement.appendChild(triggerHost);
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

    document.addEventListener("mousedown", (e) => {
      if (activeInlinePopover && e.target !== activeInlinePopover) {
        closeInlinePopover();
      }
    });

    let scheduledScan = false;
    const scanAndAttach = () => {
      scheduledScan = false;
      const detected = detectLoginFields(document);
      if (detected.usernameInput) {
        attachInlineTrigger(detected.usernameInput);
      }
      if (detected.passwordInput) {
        attachInlineTrigger(detected.passwordInput);
      }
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

    const observer = new MutationObserver(() => {
      if (!scheduledScan) {
        scheduledScan = true;
        window.requestAnimationFrame(scanAndAttach);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.requestAnimationFrame(scanAndAttach);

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
