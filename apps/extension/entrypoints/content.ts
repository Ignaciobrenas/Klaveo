// Content script ligero estilo Bitwarden: menu inline Shadow DOM con teclado, generador delegado al SW,
// banner Guardar/Actualizar cross-navegacion, autorrelleno de tarjetas, identidades y 2FA
import {
  collectAttachableFields,
  detectLoginFields,
  fillCardFields,
  fillIdentityFields,
  fillInputSafely,
  fillLoginFields,
  fillTotpCode,
} from "../lib/autofill";
import type {
  ExtensionMessage,
  InlineMatchSummary,
  PendingSaveCandidate,
} from "../lib/messages";
import { scanPageForTwoFactorQr } from "../lib/qr-capture";

let clipboardClearTimerId: number | null = null;
let lastCopiedValue: string | null = null;
let lastFocusedInput: HTMLInputElement | null = null;

const KLAVEO_BADGE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#0F1D17" stroke="#2E8B62" stroke-width="1.5"/><path d="M8 6.5V17.5M9.5 12.2L16.5 6.5M11.2 11.4L16.8 17.5" stroke="#FFD400" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function showInlineToast(message: string): void {
  const existing = document.getElementById("klaveo-inline-toast");
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = "klaveo-inline-toast";
  host.style.cssText =
    "position:fixed;bottom:16px;right:16px;z-index:2147483647;font-family:'IBM Plex Sans',system-ui,-apple-system,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });
  const box = document.createElement("div");
  box.setAttribute("role", "status");
  box.setAttribute("aria-live", "polite");
  box.style.cssText =
    "display:flex;align-items:center;gap:9px;background:#0F1D17;color:#E4EEE8;border:1px solid #2B4D3E;border-left:3px solid #FFD400;border-radius:10px;padding:10px 14px;font-size:12.5px;box-shadow:0 10px 28px rgba(0,0,0,.45);max-width:356px;";
  const iconWrap = document.createElement("span");
  iconWrap.style.cssText = "display:inline-flex;flex-shrink:0;";
  iconWrap.innerHTML = KLAVEO_BADGE_SVG;
  const textSpan = document.createElement("span");
  textSpan.textContent = message;
  box.append(iconWrap, textSpan);
  shadow.appendChild(box);
  document.documentElement.appendChild(host);
  window.setTimeout(() => host.remove(), 3400);
}

async function copyWithAutoClear(text: string, clearAfterSeconds?: number): Promise<boolean> {
  if (!text || !navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(text);
    lastCopiedValue = text;
    if (clipboardClearTimerId !== null) {
      window.clearTimeout(clipboardClearTimerId);
      clipboardClearTimerId = null;
    }
    if (clearAfterSeconds && clearAfterSeconds > 0) {
      const expected = text;
      clipboardClearTimerId = window.setTimeout(() => {
        clipboardClearTimerId = null;
        if (lastCopiedValue === expected && document.hasFocus() && navigator.clipboard) {
          void navigator.clipboard.writeText("").catch(() => undefined);
          lastCopiedValue = null;
        }
      }, clearAfterSeconds * 1000);
    }
    return true;
  } catch {
    return false;
  }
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
    "background:#0F1D17;color:#E4EEE8;border:1px solid #2B4D3E;border-top:2px solid #FFD400;border-radius:12px;padding:14px 16px;width:340px;font-family:'IBM Plex Sans',system-ui,-apple-system,sans-serif;font-size:13px;box-shadow:0 14px 36px rgba(0,0,0,.5);";

  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:center;gap:8px;margin-bottom:6px;";
  const crest = document.createElement("span");
  crest.style.cssText = "display:inline-flex;flex-shrink:0;";
  crest.innerHTML = KLAVEO_BADGE_SVG;

  const title = document.createElement("div");
  title.textContent =
    params.mode === "update"
      ? "¿Actualizar contraseña en Klaveo?"
      : "¿Guardar este acceso en Klaveo?";
  title.style.cssText = "font-weight:600;font-size:13px;letter-spacing:-0.01em;";
  head.append(crest, title);

  const desc = document.createElement("div");
  desc.textContent =
    params.mode === "update"
      ? `Se detectó una nueva contraseña para ${params.username} (${params.entryName ?? ""}).`
      : `Usuario: ${params.username}`;
  desc.style.cssText =
    "color:#93AB9D;margin-bottom:12px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:22px;";

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:6px;justify-content:space-between;align-items:center;";

  const neverBtn = document.createElement("button");
  neverBtn.type = "button";
  neverBtn.textContent = "Nunca aquí";
  neverBtn.style.cssText =
    "background:transparent;color:#93AB9D;border:none;border-radius:6px;padding:5px 6px;cursor:pointer;font-size:11.5px;text-decoration:underline;";
  neverBtn.addEventListener("click", async () => {
    host.remove();
    try {
      await browser.runtime.sendMessage({
        type: "ADD_EXCLUDED_DOMAIN",
        domainOrUrl: params.url,
      } satisfies ExtensionMessage);
      showInlineToast("Sitio añadido a la lista de exclusión de Klaveo.");
    } catch {
      // Ignorar
    }
  });

  const rightBtns = document.createElement("div");
  rightBtns.style.cssText = "display:flex;gap:6px;";

  const dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.textContent = "Ahora no";
  dismissBtn.style.cssText =
    "background:#15271F;color:#E4EEE8;border:1px solid #2B4D3E;border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;";
  dismissBtn.addEventListener("click", async () => {
    host.remove();
    try {
      await browser.runtime.sendMessage({ type: "CLEAR_PENDING_SAVE" } satisfies ExtensionMessage);
    } catch {
      // Ignorar si el SW no responde
    }
  });

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.textContent = params.mode === "update" ? "Actualizar" : "Guardar";
  saveBtn.style.cssText =
    "background:#2E8B62;color:#FFFFFF;border:1px solid #3AA676;border-radius:8px;padding:6px 13px;cursor:pointer;font-size:12px;font-weight:600;";
  saveBtn.addEventListener("click", async () => {
    try {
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
    } catch {
      host.remove();
    }
  });

  rightBtns.append(dismissBtn, saveBtn);
  actions.append(neverBtn, rightBtns);
  container.append(head, desc, actions);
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
 * Menu inline estilo Bitwarden bajo (o sobre) el campo enfocado:
 * muestra coincidencias, aviso HTTP inseguro, soporte 2FA, navegacion con teclado y generacion directa.
 */
async function openInlineAutofillPopover(
  anchorInput: HTMLInputElement,
  kind: "login" | "totp" = "login",
): Promise<void> {
  closeInlinePopover();

  let res:
    | {
        unlocked: boolean;
        enabled: boolean;
        insecure?: boolean;
        matches: InlineMatchSummary[];
      }
    | undefined;
  try {
    res = (await browser.runtime.sendMessage({
      type: "GET_INLINE_MATCHES",
      url: window.location.href,
    } satisfies ExtensionMessage)) as typeof res;
  } catch {
    return;
  }

  if (!res?.enabled) return;

  const rect = anchorInput.getBoundingClientRect();
  const host = document.createElement("div");
  host.id = "klaveo-inline-popover";
  const estimatedHeight = 230;
  const openAbove = rect.bottom + estimatedHeight > window.innerHeight && rect.top > estimatedHeight;
  const top = openAbove
    ? Math.max(8, rect.top - estimatedHeight - 4)
    : Math.min(window.innerHeight - 120, rect.bottom + 4);
  const left = Math.max(8, Math.min(window.innerWidth - 300, rect.left));
  host.style.cssText = `position:fixed;top:${top}px;left:${left}px;z-index:2147483647;`;
  const shadow = host.attachShadow({ mode: "open" });

  const panel = document.createElement("div");
  panel.style.cssText =
    "background:#0F1D17;color:#E4EEE8;border:1px solid #2B4D3E;border-top:2px solid #FFD400;border-radius:12px;padding:6px;width:300px;font-family:'IBM Plex Sans',system-ui,-apple-system,sans-serif;font-size:13px;box-shadow:0 14px 36px rgba(0,0,0,.55);";

  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:#E4EEE8;padding:4px 8px 7px;border-bottom:1px solid #233D32;margin-bottom:4px;";
  const headerLeft = document.createElement("span");
  headerLeft.style.cssText = "display:inline-flex;align-items:center;gap:6px;";
  headerLeft.innerHTML = `${KLAVEO_BADGE_SVG}<span>${kind === "totp" ? "Klaveo · 2FA" : "Klaveo"}</span>`;
  const headerRight = document.createElement("span");
  headerRight.textContent = kind === "totp" ? "Ctrl+Shift+9" : "Ctrl+Shift+L";
  headerRight.style.cssText =
    "color:#93AB9D;background:#15271F;border:1px solid #264236;border-radius:4px;padding:1px 5px;font-weight:500;font-family:monospace;font-size:10px;";
  header.append(headerLeft, headerRight);
  panel.appendChild(header);

  if (res.insecure) {
    const warn = document.createElement("div");
    warn.textContent = "Conexión HTTP sin cifrar: revisa el sitio antes de rellenar.";
    warn.style.cssText =
      "background:#3A2614;color:#F5C26B;border:1px solid #6B4423;border-radius:6px;padding:5px 8px;margin:0 2px 6px;font-size:11px;line-height:1.35;";
    panel.appendChild(warn);
  }

  const buttons: HTMLButtonElement[] = [];

  if (!res.unlocked) {
    const lockedMsg = document.createElement("div");
    lockedMsg.textContent = "Bóveda bloqueada. Abre Klaveo en la barra del navegador para desbloquear.";
    lockedMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;line-height:1.4;";
    panel.appendChild(lockedMsg);
  } else {
    const list = kind === "totp" ? res.matches.filter((m) => m.hasTotp) : res.matches;
    if (list.length === 0) {
      const emptyMsg = document.createElement("div");
      emptyMsg.textContent =
        kind === "totp"
          ? "No hay códigos 2FA guardados para este sitio."
          : "No hay accesos guardados para este sitio.";
      emptyMsg.style.cssText = "padding:8px;font-size:12px;color:#93AB9D;";
      panel.appendChild(emptyMsg);
    } else {
      for (const m of list.slice(0, 6)) {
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

        btn.addEventListener("mousedown", async (e) => {
          e.preventDefault();
          lastFocusedInput = anchorInput;
          try {
            await browser.runtime.sendMessage({
              type: kind === "totp" ? "FILL_ACTIVE_TAB_TOTP" : "FILL_ACTIVE_TAB",
              entryId: m.id,
            } satisfies ExtensionMessage);
          } finally {
            closeInlinePopover();
          }
        });

        buttons.push(btn);
        panel.appendChild(btn);
      }
    }
  }

  // Accion inline estilo Bitwarden: generar contraseña segura delegada al service worker (sin WASM en content.js)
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
    genBtn.addEventListener("mousedown", async (e) => {
      e.preventDefault();
      try {
        const genRes = (await browser.runtime.sendMessage({
          type: "GENERATE_PASSWORD",
        } satisfies ExtensionMessage)) as { ok?: boolean; password?: string } | undefined;
        const pw = genRes?.password;
        if (!pw) return;
        const fields = detectLoginFields(document, anchorInput);
        fillInputSafely(anchorInput, pw);
        if (fields.confirmPasswordInput && fields.confirmPasswordInput !== anchorInput) {
          fillInputSafely(fields.confirmPasswordInput, pw);
        }
        await copyWithAutoClear(pw, 30);
        showInlineToast("Contraseña segura generada, rellenada y copiada.");
      } finally {
        closeInlinePopover();
      }
    });
    buttons.push(genBtn);
    panel.appendChild(genBtn);
  }

  if (buttons.length > 0) {
    const kbdFooter = document.createElement("div");
    kbdFooter.textContent = "↑↓ Navegar · ↵ Rellenar · Esc Cerrar";
    kbdFooter.style.cssText =
      "border-top:1px solid #233D32;margin-top:4px;padding:5px 8px 2px;font-size:10px;color:#7E998B;font-family:monospace;letter-spacing:0.02em;";
    panel.appendChild(kbdFooter);
  }

  shadow.appendChild(panel);
  document.documentElement.appendChild(host);
  activeInlinePopover = host;
  activePopoverButtons = buttons;
  activePopoverIndex = -1;
}

interface TrackedTrigger {
  input: HTMLInputElement;
  host: HTMLElement;
  reposition: () => void;
}

const trackedTriggers: TrackedTrigger[] = [];

function cleanupDisconnectedTriggers(): void {
  for (let i = trackedTriggers.length - 1; i >= 0; i--) {
    const item = trackedTriggers[i]!;
    if (!item.input.isConnected) {
      item.host.remove();
      trackedTriggers.splice(i, 1);
    }
  }
}

/**
 * Coloca el icono inline de Klaveo en el borde derecho del input (estilo Bitwarden) con seguimiento en scroll/resize.
 */
function attachInlineTrigger(input: HTMLInputElement, kind: "login" | "totp"): void {
  if (input.dataset["klaveoInlineBound"]) return;
  input.dataset["klaveoInlineBound"] = "1";

  const triggerHost = document.createElement("div");
  triggerHost.style.cssText = "position:fixed;z-index:2147483646;pointer-events:auto;";
  const shadow = triggerHost.attachShadow({ mode: "open" });

  const btn = document.createElement("button");
  btn.type = "button";
  btn.title = kind === "totp" ? "Rellenar código 2FA con Klaveo" : "Rellenar con Klaveo";
  btn.setAttribute("aria-label", btn.title);
  btn.style.cssText =
    "display:none;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;border:1px solid #2E8B62;background:#0F1D17;color:#FFD400;cursor:pointer;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.35);";
  btn.innerHTML = KLAVEO_BADGE_SVG;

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

  input.addEventListener("focus", () => {
    lastFocusedInput = input;
    positionTrigger();
  });
  input.addEventListener("input", (e) => {
    if (e.isTrusted && activeInlinePopover) {
      closeInlinePopover();
    }
  });
  input.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (document.activeElement !== input) {
        btn.style.display = "none";
        if (activeInlinePopover && document.activeElement !== activeInlinePopover) {
          closeInlinePopover();
        }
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
    void openInlineAutofillPopover(input, kind);
  });

  shadow.appendChild(btn);
  document.documentElement.appendChild(triggerHost);
  trackedTriggers.push({ input, host: triggerHost, reposition: positionTrigger });
}

let lastCapturedSignature = "";

async function handleCredentialSubmission(anchor: HTMLInputElement | null): Promise<void> {
  const detected = detectLoginFields(document, anchor);
  const username = detected.usernameInput?.value.trim() ?? "";
  const password = detected.passwordInput?.value ?? "";
  if (!username || !password) return;

  const currentUrl = window.location.href;
  const sig = `${currentUrl}|${username}|${password.length}`;
  if (sig === lastCapturedSignature) return;
  lastCapturedSignature = sig;
  window.setTimeout(() => {
    if (lastCapturedSignature === sig) lastCapturedSignature = "";
  }, 5000);

  try {
    const status = (await browser.runtime.sendMessage({
      type: "CHECK_LOGIN_SAVE_STATUS",
      url: currentUrl,
      username,
      password,
    } satisfies ExtensionMessage)) as
      | { action: "new" | "unchanged" | "ignore" }
      | { action: "update"; entryId: string; name: string }
      | undefined;

    if (!status || status.action === "unchanged" || status.action === "ignore") return;
    if (status.action === "update") {
      showSaveOrUpdateBanner({
        url: currentUrl,
        username,
        password,
        mode: "update",
        updateEntryId: status.entryId,
        entryName: status.name,
      });
    } else {
      showSaveOrUpdateBanner({
        url: currentUrl,
        username,
        password,
        mode: "new",
      });
    }
  } catch {
    // Ignorar fallo de comunicacion en medio de navegacion
  }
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

    // Detectar envios SPA sin <form> (clic en botones de envio cuando hay contraseña escrita)
    document.addEventListener(
      "click",
      (e) => {
        const target = e.target as HTMLElement | null;
        const btn = target?.closest('button, input[type="submit"], [role="button"]');
        if (!btn) return;
        const detected = detectLoginFields(document, lastFocusedInput);
        if (detected.passwordInput && detected.passwordInput.value.length > 0) {
          void handleCredentialSubmission(detected.passwordInput);
        }
      },
      true,
    );

    const repositionAll = () => {
      cleanupDisconnectedTriggers();
      for (const item of trackedTriggers) {
        item.reposition();
      }
    };
    window.addEventListener("scroll", repositionAll, { passive: true, capture: true });
    window.addEventListener("resize", repositionAll, { passive: true });

    let autofillOnLoadAttemptedUrl = "";
    const tryAutofillOnPageLoad = async () => {
      const currentUrl = window.location.href;
      if (autofillOnLoadAttemptedUrl === currentUrl) return;
      const detected = detectLoginFields(document);
      if (!detected.passwordInput && !detected.usernameInput) return;
      // Solo rellenar automaticamente si los campos estan vacios
      if (detected.usernameInput?.value || detected.passwordInput?.value) return;

      autofillOnLoadAttemptedUrl = currentUrl;
      try {
        const res = (await browser.runtime.sendMessage({
          type: "REQUEST_AUTOFILL_ON_LOAD",
          url: currentUrl,
        } satisfies ExtensionMessage)) as
          | {
              shouldFill?: boolean;
              username?: string;
              password?: string;
              totp?: string;
              copyTotp?: boolean;
              clipboardClearSeconds?: number;
            }
          | undefined;
        if (!res?.shouldFill) return;
        const fillResult = fillLoginFields(
          { username: res.username, password: res.password, totp: res.totp },
          document,
        );
        if (fillResult.filled) {
          if (res.totp && res.copyTotp) {
            await copyWithAutoClear(res.totp, res.clipboardClearSeconds);
          }
          showInlineToast("Credenciales rellenadas automáticamente por Klaveo.");
        }
      } catch {
        // Ignorar fallo de SW al iniciar pagina
      }
    };

    // Comprobar si hay un guardado pendiente tras redireccion de login
    const checkPendingSaveBanner = async () => {
      try {
        const res = (await browser.runtime.sendMessage({
          type: "GET_PENDING_SAVE",
          url: window.location.href,
        } satisfies ExtensionMessage)) as { pending?: PendingSaveCandidate | null } | undefined;
        const p = res?.pending;
        if (p) {
          showSaveOrUpdateBanner({
            url: p.url,
            username: p.username,
            password: p.password,
            mode: p.mode,
            updateEntryId: p.updateEntryId,
            entryName: p.entryName,
          });
        }
      } catch {
        // Ignorar
      }
    };
    void checkPendingSaveBanner();

    let scheduledScan = false;
    const scanAndAttach = () => {
      scheduledScan = false;
      cleanupDisconnectedTriggers();
      const { loginFields, totpFields } = collectAttachableFields(document);

      for (const field of loginFields) {
        attachInlineTrigger(field, "login");
        if (field.type === "password" && !field.dataset["klaveoSubmitBound"]) {
          field.dataset["klaveoSubmitBound"] = "1";
          field.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && field.value.length > 0) {
              void handleCredentialSubmission(field);
            }
          });
          const form = field.form;
          if (form && !form.dataset["klaveoSubmitBound"]) {
            form.dataset["klaveoSubmitBound"] = "1";
            form.addEventListener("submit", () => {
              void handleCredentialSubmission(field);
            });
          }
        }
      }

      for (const field of totpFields) {
        attachInlineTrigger(field, "totp");
      }

      if (loginFields.length > 0) {
        void tryAutofillOnPageLoad();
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
        await copyWithAutoClear(msg.text, msg.clearAfterSeconds);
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
        const filled = fillTotpCode(msg.code, document, lastFocusedInput);
        if (filled) {
          showInlineToast("Código 2FA rellenado por Klaveo.");
        } else {
          await copyWithAutoClear(msg.code, msg.clipboardClearSeconds);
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

      if (msg.type === "FILL_IDENTITY") {
        const filled = fillIdentityFields(msg.identity, document);
        showInlineToast(
          filled
            ? "Datos de identidad rellenados por Klaveo."
            : "No se detectaron campos de identidad visibles en esta página.",
        );
        return { filled };
      }

      if (msg.type === "FILL_CREDENTIALS") {
        const result = fillLoginFields(
          { username: msg.username, password: msg.password, totp: msg.totp },
          document,
          lastFocusedInput,
        );
        if (!result.filled) {
          showInlineToast("No se detectaron campos de inicio de sesión visibles en esta página.");
          return { filled: false };
        }
        if (msg.totp && msg.copyTotp !== false) {
          await copyWithAutoClear(msg.totp, msg.clipboardClearSeconds);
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
