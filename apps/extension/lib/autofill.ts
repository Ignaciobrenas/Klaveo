// Heuristicas de deteccion de formularios, Shadow DOM, OTP multi-caja y relleno seguro de credenciales
export interface DetectedFormFields {
  usernameInput: HTMLInputElement | null;
  passwordInput: HTMLInputElement | null;
  confirmPasswordInput: HTMLInputElement | null;
  totpInput: HTMLInputElement | null;
  totpMultiInputs: HTMLInputElement[];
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
 * Detecta cuadriculas de 6 a 8 cajas individuales de 1 digito para codigos OTP/2FA.
 */
function detectSplitOtpInputs(allVisible: HTMLInputElement[]): HTMLInputElement[] {
  const singleCharCandidates = allVisible.filter((i) => {
    const allowedType =
      i.type === "text" || i.type === "tel" || i.type === "number" || i.type === "";
    if (!allowedType) return false;
    const ac = (i.autocomplete || "").toLowerCase();
    const isOneChar = i.maxLength === 1 || i.getAttribute("maxlength") === "1";
    const isNumericHint =
      i.inputMode === "numeric" ||
      ac === "one-time-code" ||
      /(otp|totp|2fa|mfa|code|codigo|digit|pin)/i.test(
        `${i.name} ${i.id} ${i.getAttribute("aria-label") ?? ""}`,
      );
    return isOneChar && (isNumericHint || allVisible.length <= 10);
  });

  if (singleCharCandidates.length < 6) return [];

  // Agrupar por contenedor cercano (padre o abuelo) para asegurar cajas contiguas del mismo widget
  const groups = new Map<HTMLElement | null, HTMLInputElement[]>();
  for (const input of singleCharCandidates) {
    const container = input.parentElement?.parentElement ?? input.parentElement;
    const list = groups.get(container) ?? [];
    list.push(input);
    groups.set(container, list);
  }

  for (const group of groups.values()) {
    if (group.length >= 6 && group.length <= 8) {
      return group;
    }
  }
  return singleCharCandidates.length >= 6 && singleCharCandidates.length <= 8
    ? singleCharCandidates
    : [];
}

/**
 * Detecta campos de usuario, contraseña, confirmacion y TOTP (simple o multi-caja) en el documento actual.
 */
export function detectLoginFields(root: Document | ShadowRoot = document): DetectedFormFields {
  const all = collectInputsDeep(root).filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );

  const passwords = all.filter((i) => i.type === "password");
  const passwordInput = passwords[0] ?? null;
  const confirmPasswordInput = passwords[1] ?? null;

  const totpMultiInputs = detectSplitOtpInputs(all);

  const usernameInput =
    all.find((i) => {
      if (
        i.type === "password" ||
        i.type === "hidden" ||
        i.type === "checkbox" ||
        i.type === "radio" ||
        totpMultiInputs.includes(i)
      ) {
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
      if (i.type === "password" || i.type === "hidden" || totpMultiInputs.includes(i)) {
        return false;
      }
      const ac = (i.autocomplete || "").toLowerCase();
      const hints =
        `${i.name} ${i.id} ${i.placeholder} ${i.getAttribute("aria-label") ?? ""}`.toLowerCase();
      return (
        ac === "one-time-code" ||
        /(otp|totp|2fa|mfa|codigo|verification|authenticator|token)/.test(hints)
      );
    }) ?? null;

  let formKind: DetectedFormFields["formKind"] = "unknown";
  if (passwords.length >= 2) {
    formKind = usernameInput ? "register" : "password_change";
  } else if (passwordInput || usernameInput) {
    formKind = "login";
  }

  return {
    usernameInput,
    passwordInput,
    confirmPasswordInput,
    totpInput,
    totpMultiInputs,
    formKind,
  };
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

export interface DetectedCardFields {
  cardholderInput: HTMLInputElement | null;
  numberInput: HTMLInputElement | null;
  expMonthInput: HTMLInputElement | HTMLSelectElement | null;
  expYearInput: HTMLInputElement | HTMLSelectElement | null;
  expCombinedInput: HTMLInputElement | null;
  cvvInput: HTMLInputElement | null;
}

export interface CardFillPayload {
  cardholderName: string;
  number: string;
  expMonth: string;
  expYear: string;
  code: string;
}

/**
 * Detecta campos de tarjeta de pago (titular, numero, caducidad y CVV) visibles en el formulario.
 */
export function detectCardFields(root: Document | ShadowRoot = document): DetectedCardFields {
  const inputs = collectInputsDeep(root).filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );
  const selects = Array.from(root.querySelectorAll("select")).filter(
    (s) => !s.disabled && isElementTrulyVisible(s),
  );

  const hintOf = (el: HTMLElement) =>
    `${el.getAttribute("autocomplete") ?? ""} ${el.getAttribute("name") ?? ""} ${el.id} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase();

  const numberInput =
    inputs.find((i) => /(cc-number|cardnumber|card-number|card_number|numero.?tarjeta|pan)/.test(hintOf(i))) ??
    null;
  const cardholderInput =
    inputs.find((i) => /(cc-name|cardholder|card-name|titular|name.?on.?card)/.test(hintOf(i))) ??
    null;
  const cvvInput =
    inputs.find((i) => /(cc-csc|cvv|cvc|security.?code|codigo.?seguridad)/.test(hintOf(i))) ??
    null;
  const expCombinedInput =
    inputs.find((i) => /(cc-exp\b|expir|mm\s*\/\s*yy|caducidad)/.test(hintOf(i)) && !/(month|mes|year|ano|año)/.test(hintOf(i))) ??
    null;

  const allControls: Array<HTMLInputElement | HTMLSelectElement> = [...inputs, ...selects];
  const expMonthInput =
    allControls.find((el) => /(cc-exp-month|exp.?month|mes.?caduc)/.test(hintOf(el))) ?? null;
  const expYearInput =
    allControls.find((el) => /(cc-exp-year|exp.?year|ano.?caduc|año.?caduc)/.test(hintOf(el))) ?? null;

  return {
    cardholderInput,
    numberInput,
    expMonthInput,
    expYearInput,
    expCombinedInput,
    cvvInput,
  };
}

function fillSelectSafely(select: HTMLSelectElement, value: string): void {
  const clean = value.trim();
  const padded = clean.padStart(2, "0");
  const shortYear = clean.length === 4 ? clean.slice(-2) : clean;
  const match = Array.from(select.options).find(
    (opt) =>
      opt.value === clean ||
      opt.value === padded ||
      opt.value === shortYear ||
      opt.text.trim() === clean ||
      opt.text.trim() === padded,
  );
  if (match) {
    select.value = match.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/**
 * Rellena una tarjeta de pago en el formulario activo (estilo Bitwarden).
 */
export function fillCardFields(card: CardFillPayload, root: Document | ShadowRoot = document): boolean {
  const fields = detectCardFields(root);
  let filledAny = false;

  if (fields.cardholderInput && card.cardholderName) {
    fillInputSafely(fields.cardholderInput, card.cardholderName);
    filledAny = true;
  }
  if (fields.numberInput && card.number) {
    fillInputSafely(fields.numberInput, card.number);
    filledAny = true;
  }
  if (fields.expCombinedInput && card.expMonth && card.expYear) {
    const yy = card.expYear.length === 4 ? card.expYear.slice(-2) : card.expYear;
    fillInputSafely(fields.expCombinedInput, `${card.expMonth.padStart(2, "0")}/${yy}`);
    filledAny = true;
  }
  if (fields.expMonthInput && card.expMonth) {
    if (fields.expMonthInput instanceof HTMLSelectElement) {
      fillSelectSafely(fields.expMonthInput, card.expMonth);
    } else {
      fillInputSafely(fields.expMonthInput, card.expMonth.padStart(2, "0"));
    }
    filledAny = true;
  }
  if (fields.expYearInput && card.expYear) {
    if (fields.expYearInput instanceof HTMLSelectElement) {
      fillSelectSafely(fields.expYearInput, card.expYear);
    } else {
      fillInputSafely(fields.expYearInput, card.expYear);
    }
    filledAny = true;
  }
  if (fields.cvvInput && card.code) {
    fillInputSafely(fields.cvvInput, card.code);
    filledAny = true;
  }

  return filledAny;
}

/**
 * Rellena un codigo 2FA/TOTP tanto en campos unicos como en cuadriculas de 6-8 cajas separadas.
 */
export function fillTotpCode(code: string, root: Document | ShadowRoot = document): boolean {
  const clean = code.replace(/\s+/g, "").trim();
  if (!clean) return false;

  const fields = detectLoginFields(root);
  if (fields.totpMultiInputs.length >= 4) {
    const digits = clean.split("");
    fields.totpMultiInputs.forEach((box, idx) => {
      const char = digits[idx] ?? "";
      fillInputSafely(box, char);
    });
    const lastBox = fields.totpMultiInputs[Math.min(digits.length, fields.totpMultiInputs.length) - 1];
    lastBox?.focus();
    return true;
  }

  if (fields.totpInput) {
    fillInputSafely(fields.totpInput, clean);
    fields.totpInput.focus();
    return true;
  }

  return false;
}
