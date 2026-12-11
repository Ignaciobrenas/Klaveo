// Content script estilo Bitwarden: menu inline Shadow DOM con teclado y scroll, generador inline, banner Guardar/Actualizar y tarjetas
import { generatePassword } from "@klaveo/crypto";
import {
  detectLoginFields,
  fillCardFields,
  fillInputSafely,
  fillTotpCode,
} from "../lib/autofill";
import type { ExtensionMessage, InlineMatchSummary } from "../lib/messages";
import { scanPageForTwoFactorQr } from "../lib/qr-capture";

function showInlineToast(message: string): void {
  const existing = document.getElementById("klaveo-inline-toast");
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = "klaveo-inline-toast";
  host.style.cssText =
    "position:fixed;bottom:16px;right:16px;z-index:2147483647;font-family:system-ui,-apple-system,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });
  const box = document.createElement("div");
  box.textContent = message;
  box.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #264236;border-left:3px solid #2E8B62;border-radius:8px;padding:10px 14px;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.35);";
  shadow.appendChild(box);
  document.documentElement.appendChild(host);
  window.setTimeout(() => host.remove(), 3200);
}

/**
 * Barra superior estilo Bitwarden para guardar una credencial nueva o actualizar una contraseña modificada.
 */
function showSaveOrUpdateBanner(params: {
  url: string;
  username: string;
  password: string;
  mode: "new" | "update";
  updateEntryId?: string;
  entryName?: string;
}): void {
  const existing = document.getElementById("klaveo-save-banner");
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = "klaveo-save-banner";
  host.style.cssText = "position:fixed;top:12px;right:16px;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });

  const container = document.createElement("div");
  container.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #264236;border-top:3px solid #2E8B62;border-radius:10px;padding:14px 16px;width:320px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.4);";

  const title = document.createElement("div");
  title.textContent =
    params.mode === "update"
      ? `¿Actualizar contraseña en Klaveo?`
      : "¿Guardar este acceso en Klaveo?";
  title.style.cssText = "font-weight:600;margin-bottom:4px;font-size:13px;";

  const desc = document.createElement("div");
  desc.textContent =
    params.mode === "update"
      ? `Se detectó una nueva contraseña para ${params.username} (${params.entryName ?? ""}).`
      : `Usuario: ${params.username}`;
  desc.style.cssText =
    "color:#93AB9D;margin-bottom:12px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;";

  const dismissBtn = document.createElement("button");
  dismissBtn.textContent = "Ahora no";
  dismissBtn.style.cssText =
    "background:#1B3228;color:#E4EEE8;border:1px solid #264236;border-radius:8px;padding:6px 11px;cursor:pointer;font-size:12px;";
  dismissBtn.addEventListener("click", () => host.remove());

  const saveBtn = document.createElement("button");
  saveBtn.textContent = params.mode === "update" ? "Actualizar" : "Guardar";
  saveBtn.style.cssText =
    "background:#2E8B62;color:#FFFFFF;border:none;border-radius:8px;padding:6px 13px;cursor:pointer;font-size:12px;font-weight:600;";
  saveBtn.addEventListener("click", async () => {
    await browser.runtime.sendMessage({
      type: "SAVE_DETECTED_LOGIN",
      url: params.url,
      username: params.username,
      password: params.password,
      updateEntryId: params.updateEntryId,
    } satisfies ExtensionMessage);
    host.remove();
    showInlineToast(
      params.mode === "update"
        ? "Contraseña actualizada en Klaveo."
        : "Acceso guardado en Klaveo.",
    );
  });

  actions.append(dismissBtn, saveBtn);
  container.append(title, desc, actions);
  shadow.appendChild(container);
  document.documentElement.appendChild(host);
}

let activeInlinePopover: HTMLElement | null = null;
let activePopoverButtons: HTMLButtonElement[] = [];
let activePopoverIndex = -1;

function closeInlinePopover(): void {
  if (activeInlinePopover) {
    activeInlinePopover.remove();
    activeInlinePopover = null;
    activePopoverButtons = [];
    activePopoverIndex = -1;
  }
}

function highlightPopoverItem(nextIdx: number): void {
  if (activePopoverButtons.length === 0) return;
  activePopoverIndex =
    ((nextIdx % activePopoverButtons.length) + activePopoverButtons.length) %
    activePopoverButtons.length;
  activePopoverButtons.forEach((btn, idx) => {
    btn.style.background = idx === activePopoverIndex ? "#1B3228" : "transparent";
  });
}

/**
 * Menu inline estilo Bitwarden bajo el campo enfocado:
 * muestra coincidencias, soporte 2FA, navegacion con teclado y generacion directa de contraseñas.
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
  const top = Math.min(window.innerHeight - 220, rect.bottom + 4);
  const left = Math.max(8, Math.min(window.innerWidth - 300, rect.left));
  host.style.cssText = `position:fixed;top:${top}px;left:${left}px;z-index:2147483647;`;
  const shadow = host.attachShadow({ mode: "open" });

  const panel = document.createElement("div");
  panel.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #264236;border-radius:10px;padding:6px;width:288px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.45);";

  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:#7CCBA2;padding:4px 8px 6px;border-bottom:1px solid #264236;margin-bottom:4px;";
  const headerLeft = document.createElement("span");
  headerLeft.textContent = "Klaveo";
  const headerRight = document.createElement("span");
  headerRight.textContent = "Ctrl+Shift+L";
  headerRight.style.cssText = "color:#93AB9D;font-weight:400;font-family:monospace;font-size:10px;";
  header.append(headerLeft, headerRight);
  panel.appendChild(header);

  const buttons: HTMLButtonElement[] = [];

  if (!res.unlocked) {
    const lockedMsg = document.createElement("div");
    lockedMsg.textContent = "Bóveda bloqueada. Abre Klaveo en la barra del navegador para desbloquear.";
    lockedMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;line-height:1.4;";
    panel.appendChild(lockedMsg);
  } else if (res.matches.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.textContent = "No hay accesos guardados para este sitio.";
    emptyMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;";
    panel.appendChild(emptyMsg);
  } else {
    for (const m of res.matches.slice(0, 6)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText =
        "display:flex;width:100%;align-items:center;gap:10px;background:transparent;border:none;border-radius:8px;padding:7px 8px;color:#E4EEE8;cursor:pointer;text-align:left;";
      btn.addEventListener("mouseenter", () => {
        highlightPopoverItem(buttons.indexOf(btn));
      });

      const avatar = document.createElement("span");
      avatar.textContent = (m.name.slice(0, 2) || "KL").toUpperCase();
      avatar.style.cssText =
        "display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;background:#1B3228;border:1px solid #264236;color:#7CCBA2;font-size:11px;font-weight:600;font-family:monospace;flex-shrink:0;";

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
      btn.append(avatar, info);

      if (m.hasTotp) {
        const tag = document.createElement("span");
        tag.textContent = "2FA";
        tag.style.cssText =
          "font-size:10px;font-weight:600;color:#7CCBA2;background:#1B3228;border:1px solid #2E8B62;border-radius:999px;padding:1px 6px;flex-shrink:0;";
        btn.appendChild(tag);
      }

      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        void browser.runtime
          .sendMessage({
            type: "FILL_ACTIVE_TAB",
            entryId: m.id,
          } satisfies ExtensionMessage)
          .then(() => closeInlinePopover());
      });

      buttons.push(btn);
      panel.appendChild(btn);
    }
  }

  // Accion inline estilo Bitwarden: generar contraseña segura directamente en campos de contraseña
  if (anchorInput.type === "password") {
    const divider = document.createElement("div");
    divider.style.cssText = "height:1px;background:#264236;margin:4px 0;";
    panel.appendChild(divider);

    const genBtn = document.createElement("button");
    genBtn.type = "button";
    genBtn.textContent = "Generar y rellenar contraseña segura";
    genBtn.style.cssText =
      "display:flex;width:100%;align-items:center;gap:8px;background:transparent;border:none;border-radius:8px;padding:7px 8px;color:#7CCBA2;font-size:12px;font-weight:500;cursor:pointer;text-align:left;";
    genBtn.addEventListener("mouseenter", () => {
      highlightPopoverItem(buttons.indexOf(genBtn));
    });
    genBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const pw = generatePassword({
        length: 20,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: true,
      });
      const fields = detectLoginFields(document);
      fillInputSafely(anchorInput, pw);
      if (fields.confirmPasswordInput && fields.confirmPasswordInput !== anchorInput) {
        fillInputSafely(fields.confirmPasswordInput, pw);
      }
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(pw).catch(() => undefined);
      }
      closeInlinePopover();
      showInlineToast("Contraseña segura generada, rellenada y copiada.");
    });
    buttons.push(genBtn);
    panel.appendChild(genBtn);
  }

  shadow.appendChild(panel);
  document.documentElement.appendChild(host);
  activeInlinePopover = host;
  activePopoverButtons = buttons;
  activePopoverIndex = -1;
}

const trackedTriggers: Array<{ input: HTMLInputElement; reposition: () => void }> = [];

/**
 * Coloca el icono inline de Klaveo en el borde derecho del input (estilo Bitwarden) con seguimiento en scroll/resize.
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
    "display:none;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;border:1px solid #2E8B62;background:#15271F;color:#7CCBA2;cursor:pointer;padding:0;";
  btn.innerHTML =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>';

  const positionTrigger = () => {
    if (!input.isConnected || document.activeElement !== input) {
      btn.style.display = "none";
      return;
    }
    const rect = input.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 18 || rect.bottom < 0 || rect.top > window.innerHeight) {
      btn.style.display = "none";
      return;
    }
    triggerHost.style.top = `${rect.top + (rect.height - 22) / 2}px`;
    triggerHost.style.left = `${rect.right - 28}px`;
    btn.style.display = "flex";
  };

  input.addEventListener("focus", positionTrigger);
  input.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (document.activeElement !== input) {
        btn.style.display = "none";
      }
    }, 150);
  });
  input.addEventListener("keydown", (e) => {
    if (!activeInlinePopover) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      highlightPopoverItem(activePopoverIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      highlightPopoverItem(activePopoverIndex - 1);
    } else if (e.key === "Enter" && activePopoverIndex >= 0) {
      e.preventDefault();
      activePopoverButtons[activePopoverIndex]?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true }),
      );
    } else if (e.key === "Escape") {
      closeInlinePopover();
    }
  });

  btn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    void openInlineAutofillPopover(input);
  });

  shadow.appendChild(btn);
  document.documentElement.appendChild(triggerHost);
  trackedTriggers.push({ input, reposition: positionTrigger });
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

    const repositionAll = () => {
      for (const item of trackedTriggers) {
        item.reposition();
      }
    };
    window.addEventListener("scroll", repositionAll, { passive: true, capture: true });
    window.addEventListener("resize", repositionAll, { passive: true });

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
            if (!username || !password) return;
            const currentUrl = window.location.href;
            void browser.runtime
              .sendMessage({
                type: "CHECK_LOGIN_SAVE_STATUS",
                url: currentUrl,
                username,
                password,
              } satisfies ExtensionMessage)
              .then((status: unknown) => {
                const res = status as
                  | { action: "new" | "unchanged" | "ignore" }
                  | { action: "update"; entryId: string; name: string }
                  | undefined;
                if (!res || res.action === "unchanged" || res.action === "ignore") return;
                if (res.action === "update") {
                  showSaveOrUpdateBanner({
                    url: currentUrl,
                    username,
                    password,
                    mode: "update",
                    updateEntryId: res.entryId,
                    entryName: res.name,
                  });
                } else {
                  showSaveOrUpdateBanner({
                    url: currentUrl,
                    username,
                    password,
                    mode: "new",
                  });
                }
              })
              .catch(() => undefined);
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

      if (msg.type === "COPY_TO_CLIPBOARD") {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(msg.text).catch(() => undefined);
        }
        showInlineToast(
          msg.label ? `${msg.label} copiado al portapapeles.` : "Copiado al portapapeles.",
        );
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

      if (msg.type === "FILL_CARD") {
        const filled = fillCardFields(
          {
            cardholderName: msg.cardholderName,
            number: msg.number,
            expMonth: msg.expMonth,
            expYear: msg.expYear,
            code: msg.code,
          },
          document,
        );
        showInlineToast(
          filled
            ? "Datos de tarjeta rellenados por Klaveo."
            : "No se detectaron campos de tarjeta visibles en esta página.",
        );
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
