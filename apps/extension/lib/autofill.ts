// Heuristicas de deteccion de formularios, Shadow DOM y relleno seguro de credenciales
export interface DetectedFormFields {
  usernameInput: HTMLInputElement | null;
  passwordInput: HTMLInputElement | null;
  confirmPasswordInput: HTMLInputElement | null;
  totpInput: HTMLInputElement | null;
  formKind: "login" | "register" | "password_change" | "unknown";
}

/**
 * Comprueba que un campo sea realmente visible para evitar ataques de formularios ocultos.
 */
export function isElementTrulyVisible(el: HTMLElement): boolean {
  if (el.hidden) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity) < 0.1
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width >= 20 && rect.height >= 16;
}

/**
 * Recolecta todos los inputs de texto/correo/contraseña incluyendo Shadow DOM abierto.
 */
export function collectInputsDeep(root: Document | ShadowRoot = document): HTMLInputElement[] {
  const inputs: HTMLInputElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    const el = node as HTMLElement;
    if (el.tagName === "INPUT") {
      inputs.push(el as HTMLInputElement);
    }
    if (el.shadowRoot) {
      inputs.push(...collectInputsDeep(el.shadowRoot));
    }
    node = walker.nextNode();
  }
  return inputs;
}

/**
 * Detecta campos de usuario, contraseña, confirmacion y TOTP en el documento actual.
 */
export function detectLoginFields(root: Document | ShadowRoot = document): DetectedFormFields {
  const all = collectInputsDeep(root).filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );

  const passwords = all.filter((i) => i.type === "password");
  const passwordInput = passwords[0] ?? null;
  const confirmPasswordInput = passwords[1] ?? null;

  const usernameInput =
    all.find((i) => {
      if (i.type === "password" || i.type === "hidden" || i.type === "checkbox" || i.type === "radio") {
        return false;
      }
      const ac = (i.autocomplete || "").toLowerCase();
      const hints = `${i.name} ${i.id} ${i.placeholder} ${i.getAttribute("aria-label") ?? ""}`.toLowerCase();
      return (
        i.type === "email" ||
        ac.includes("username") ||
        ac.includes("email") ||
        /(user|email|correo|login|account|usuario)/.test(hints)
      );
    }) ?? null;

  const totpInput =
    all.find((i) => {
      const ac = (i.autocomplete || "").toLowerCase();
      const hints = `${i.name} ${i.id} ${i.placeholder}`.toLowerCase();
      return ac === "one-time-code" || /(otp|totp|2fa|mfa|codigo)/.test(hints);
    }) ?? null;

  let formKind: DetectedFormFields["formKind"] = "unknown";
  if (passwords.length >= 2) {
    formKind = usernameInput ? "register" : "password_change";
  } else if (passwordInput || usernameInput) {
    formKind = "login";
  }

  return { usernameInput, passwordInput, confirmPasswordInput, totpInput, formKind };
}

/**
 * Rellena un input disparando eventos nativos compatibles con React, Vue y Angular.
 */
export function fillInputSafely(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (proto?.set) {
    proto.set.call(input, value);
  } else {
    input.value = value;
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
