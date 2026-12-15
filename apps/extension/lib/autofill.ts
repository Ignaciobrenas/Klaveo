// Heuristicas avanzadas de deteccion de formularios, Shadow DOM, labels, OTP multi-caja, tarjetas e identidades
import type { IdentityInputPayload } from "./messages";

export interface DetectedFormFields {
  usernameInput: HTMLInputElement | null;
  passwordInput: HTMLInputElement | null;
  confirmPasswordInput: HTMLInputElement | null;
  totpInput: HTMLInputElement | null;
  totpMultiInputs: HTMLInputElement[];
  formKind: "login" | "register" | "password_change" | "unknown";
}

export interface FillLoginResult {
  filled: boolean;
  filledUsername: boolean;
  filledPassword: boolean;
  filledTotp: boolean;
}

/**
 * Comprueba que un campo sea realmente visible para evitar ataques de formularios ocultos.
 */
export function isElementTrulyVisible(el: HTMLElement): boolean {
  if (el.hidden) return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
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
 * Recolecta todos los inputs y selects incluyendo Shadow DOM abierto.
 */
export function collectControlsDeep(root: Document | ShadowRoot = document): {
  inputs: HTMLInputElement[];
  selects: HTMLSelectElement[];
} {
  const inputs: HTMLInputElement[] = [];
  const selects: HTMLSelectElement[] = [];
  const doc = root instanceof Document ? root : root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    const el = node as HTMLElement;
    if (el.tagName === "INPUT") {
      inputs.push(el as HTMLInputElement);
    } else if (el.tagName === "SELECT") {
      selects.push(el as HTMLSelectElement);
    }
    if (el.shadowRoot) {
      const nested = collectControlsDeep(el.shadowRoot);
      inputs.push(...nested.inputs);
      selects.push(...nested.selects);
    }
    node = walker.nextNode();
  }
  return { inputs, selects };
}

/**
 * Recolecta todos los inputs de texto/correo/contraseña incluyendo Shadow DOM abierto.
 */
export function collectInputsDeep(root: Document | ShadowRoot = document): HTMLInputElement[] {
  return collectControlsDeep(root).inputs;
}

/**
 * Extrae pistas semanticas de atributos y etiquetas <label> asociadas al control.
 */
export function getFieldHints(el: HTMLElement): string {
  const parts: string[] = [
    el.getAttribute("autocomplete") ?? "",
    el.getAttribute("name") ?? "",
    el.id ?? "",
    el.getAttribute("placeholder") ?? "",
    el.getAttribute("aria-label") ?? "",
    el.getAttribute("title") ?? "",
  ];

  // Buscar <label for="id"> en la raiz del elemento (Document o ShadowRoot)
  if (el.id) {
    const rootNode = el.getRootNode();
    if (rootNode instanceof Document || rootNode instanceof ShadowRoot) {
      try {
        const escaped =
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(el.id)
            : el.id.replace(/["\\]/g, "\\$&");
        const label = rootNode.querySelector(`label[for="${escaped}"]`);
        if (label?.textContent) {
          parts.push(label.textContent.trim());
        }
      } catch {
        // Ignorar selectores invalidos
      }
    }
  }

  // Etiqueta envolvente <label><input /></label>
  const parentLabel = el.closest("label");
  if (parentLabel?.textContent) {
    parts.push(parentLabel.textContent.trim());
  }

  // aria-labelledby
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const rootNode = el.getRootNode();
    if (rootNode instanceof Document || rootNode instanceof ShadowRoot) {
      for (const refId of labelledBy.split(/\s+/)) {
        if (!refId) continue;
        const refEl = rootNode.getElementById(refId);
        if (refEl?.textContent) {
          parts.push(refEl.textContent.trim());
        }
      }
    }
  }

  return parts.join(" ").toLowerCase();
}

function isSearchInput(input: HTMLInputElement, hints: string): boolean {
  if (input.type === "search") return true;
  if (input.getAttribute("role") === "searchbox") return true;
  const ac = (input.autocomplete || "").toLowerCase();
  if (ac.includes("username") || ac.includes("email")) return false;
  return /\b(search|buscar|busqueda|búsqueda|query|filter|filtrar)\b/i.test(hints);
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
    const hints = getFieldHints(i);
    const isNumericHint =
      i.inputMode === "numeric" ||
      ac === "one-time-code" ||
      /(otp|totp|2fa|mfa|code|codigo|código|digit|digito|dígito|pin|verif)/i.test(hints);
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

function scoreUsernameCandidate(
  input: HTMLInputElement,
  passwordInput: HTMLInputElement | null,
  allInputs: HTMLInputElement[],
): number {
  const disallowedTypes = new Set([
    "password",
    "hidden",
    "checkbox",
    "radio",
    "submit",
    "button",
    "reset",
    "file",
    "image",
    "range",
    "color",
    "date",
    "datetime-local",
    "month",
    "week",
    "time",
  ]);
  if (disallowedTypes.has(input.type)) return -100;

  const hints = getFieldHints(input);
  if (isSearchInput(input, hints)) return -100;

  const ac = (input.autocomplete || "").toLowerCase();
  let score = 0;

  if (ac.includes("username")) score += 60;
  if (ac.includes("email")) score += 55;
  if (input.type === "email") score += 50;
  if (/(email|e-mail|correo|username|usuario|login|account|identifier|identificador|cuenta)/.test(hints)) {
    score += 35;
  }
  if (input.type === "tel" && /(phone|tel|movil|móvil|usuario|login|account|identifier)/.test(hints)) {
    score += 20;
  }

  // Penalizar campos claramente no de usuario (codigo OTP, tarjeta, direccion, etc.)
  if (/(otp|totp|2fa|mfa|cc-number|card|cvv|cvc|postal|zip|coupon|promo|captcha)/.test(hints)) {
    score -= 60;
  }

  // Preferir fuertemente inputs dentro del mismo <form> que el campo de contraseña
  if (passwordInput) {
    if (passwordInput.form && input.form === passwordInput.form) {
      score += 40;
      const pwIdx = allInputs.indexOf(passwordInput);
      const uIdx = allInputs.indexOf(input);
      if (uIdx >= 0 && pwIdx >= 0 && uIdx < pwIdx) {
        score += 15;
        // Si es el input de texto inmediatamente anterior al password dentro del mismo formulario
        if (pwIdx - uIdx <= 2 && (input.type === "text" || input.type === "email" || input.type === "")) {
          score += 20;
        }
      }
    } else if (passwordInput.form && input.form && input.form !== passwordInput.form) {
      score -= 35;
    }
  }

  return score;
}

/**
 * Detecta campos de usuario, contraseña, confirmacion y TOTP (simple o multi-caja).
 * Si se indica `preferredAnchor`, prioriza el formulario o contenedor de ese campo.
 */
export function detectLoginFields(
  root: Document | ShadowRoot = document,
  preferredAnchor?: HTMLInputElement | null,
): DetectedFormFields {
  const all = collectInputsDeep(root).filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );

  // Si el usuario enfoco un input dentro de un formulario especifico, priorizar ese formulario
  const scopedForm = preferredAnchor?.form ?? null;
  const scoped = scopedForm ? all.filter((i) => i.form === scopedForm) : all;
  const activePool = scoped.length > 0 ? scoped : all;

  const passwords = activePool.filter((i) => i.type === "password");
  let passwordInput: HTMLInputElement | null = passwords[0] ?? null;
  let confirmPasswordInput: HTMLInputElement | null = passwords[1] ?? null;

  if (preferredAnchor && preferredAnchor.type === "password" && passwords.includes(preferredAnchor)) {
    passwordInput = preferredAnchor;
    confirmPasswordInput = passwords.find((p) => p !== preferredAnchor) ?? null;
  }

  const totpMultiInputs = detectSplitOtpInputs(activePool);

  let usernameInput: HTMLInputElement | null = null;
  let bestScore = 15; // Umbral minimo para evitar falsos positivos en inputs genericos
  for (const candidate of activePool) {
    if (totpMultiInputs.includes(candidate)) continue;
    const score = scoreUsernameCandidate(candidate, passwordInput, activePool);
    if (score > bestScore) {
      bestScore = score;
      usernameInput = candidate;
    }
  }

  // Si hay preferredAnchor y es un campo de texto/email que podria ser usuario en un flujo multipaso
  if (
    !usernameInput &&
    preferredAnchor &&
    preferredAnchor.type !== "password" &&
    activePool.includes(preferredAnchor) &&
    !totpMultiInputs.includes(preferredAnchor)
  ) {
    const score = scoreUsernameCandidate(preferredAnchor, passwordInput, activePool);
    if (score >= 10) {
      usernameInput = preferredAnchor;
    }
  }

  const totpInput =
    activePool.find((i) => {
      if (
        i.type === "password" ||
        i.type === "hidden" ||
        i === usernameInput ||
        totpMultiInputs.includes(i)
      ) {
        return false;
      }
      const ac = (i.autocomplete || "").toLowerCase();
      const hints = getFieldHints(i);
      return (
        ac === "one-time-code" ||
        /(otp|totp|2fa|mfa|codigo|código|verification|verificación|authenticator|autenticador|token|6.?digit)/.test(
          hints,
        )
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
 * Recolecta todos los campos visibles donde conviene acoplar el disparador inline de Klaveo.
 */
export function collectAttachableFields(root: Document | ShadowRoot = document): {
  loginFields: HTMLInputElement[];
  totpFields: HTMLInputElement[];
} {
  const all = collectInputsDeep(root).filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );
  const loginSet = new Set<HTMLInputElement>();
  const totpSet = new Set<HTMLInputElement>();

  // Agrupar por formulario (o null si estan fuera de <form>)
  const byForm = new Map<HTMLFormElement | null, HTMLInputElement[]>();
  for (const input of all) {
    const list = byForm.get(input.form) ?? [];
    list.push(input);
    byForm.set(input.form, list);
  }

  for (const [, group] of byForm) {
    const anchor = group.find((i) => i.type === "password") ?? group[0] ?? null;
    const detected = detectLoginFields(root, anchor);
    if (detected.usernameInput) loginSet.add(detected.usernameInput);
    if (detected.passwordInput) loginSet.add(detected.passwordInput);
    if (detected.confirmPasswordInput) loginSet.add(detected.confirmPasswordInput);
    if (detected.totpInput) totpSet.add(detected.totpInput);
  }

  return {
    loginFields: Array.from(loginSet),
    totpFields: Array.from(totpSet),
  };
}

/**
 * Rellena un input disparando eventos nativos compatibles con React, Vue, Angular y Svelte.
 */
export function fillInputSafely(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (proto?.set) {
    proto.set.call(input, value);
  } else {
    input.value = value;
  }

  try {
    input.dispatchEvent(
      new InputEvent("input", { bubbles: true, cancelable: true, inputType: "insertText", data: value }),
    );
  } catch {
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function fillSelectSafely(select: HTMLSelectElement, value: string): boolean {
  const clean = value.trim().toLowerCase();
  if (!clean) return false;
  const padded = clean.padStart(2, "0");
  const unpadded = String(Number(clean));
  const shortYear = clean.length === 4 ? clean.slice(-2) : clean;
  const match = Array.from(select.options).find((opt) => {
    const ov = opt.value.trim().toLowerCase();
    const ot = opt.text.trim().toLowerCase();
    return (
      ov === clean ||
      ov === padded ||
      ov === unpadded ||
      ov === shortYear ||
      ot === clean ||
      ot === padded ||
      ot === unpadded ||
      ot.startsWith(`${padded} `) ||
      ot.startsWith(`${padded}-`)
    );
  });
  if (match) {
    select.value = match.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  return false;
}

/**
 * Rellena credenciales de acceso (usuario, contraseña y opcionalmente TOTP) e informa con precision que se relleno.
 */
export function fillLoginFields(
  creds: { username?: string; password?: string; totp?: string },
  root: Document | ShadowRoot = document,
  preferredAnchor?: HTMLInputElement | null,
): FillLoginResult {
  const fields = detectLoginFields(root, preferredAnchor);
  let filledUsername = false;
  let filledPassword = false;
  let filledTotp = false;

  if (fields.usernameInput && creds.username) {
    fillInputSafely(fields.usernameInput, creds.username);
    filledUsername = true;
  }
  if (fields.passwordInput && creds.password) {
    fillInputSafely(fields.passwordInput, creds.password);
    filledPassword = true;
  }
  if (creds.totp) {
    filledTotp = fillTotpCode(creds.totp, root, preferredAnchor);
  }

  return {
    filled: filledUsername || filledPassword || filledTotp,
    filledUsername,
    filledPassword,
    filledTotp,
  };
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
 * Detecta campos de tarjeta de pago (titular, numero, caducidad y CVV) visibles incluyendo Shadow DOM.
 */
export function detectCardFields(root: Document | ShadowRoot = document): DetectedCardFields {
  const collected = collectControlsDeep(root);
  const inputs = collected.inputs.filter(
    (input) => !input.disabled && !input.readOnly && isElementTrulyVisible(input),
  );
  const selects = collected.selects.filter(
    (s) => !s.disabled && isElementTrulyVisible(s),
  );

  const numberInput =
    inputs.find((i) =>
      /(cc-number|cardnumber|card-number|card_number|numero.?tarjeta|número.?tarjeta|credit.?card|\bpan\b)/.test(
        getFieldHints(i),
      ),
    ) ?? null;
  const cardholderInput =
    inputs.find((i) =>
      /(cc-name|cardholder|card-name|card_name|titular|name.?on.?card|nombre.?tarjeta)/.test(
        getFieldHints(i),
      ),
    ) ?? null;
  const cvvInput =
    inputs.find((i) =>
      /(cc-csc|cvv|cvc|security.?code|codigo.?seguridad|código.?seguridad)/.test(getFieldHints(i)),
    ) ?? null;
  const expCombinedInput =
    inputs.find((i) => {
      const h = getFieldHints(i);
      return (
        /(cc-exp\b|expir|mm\s*\/\s*yy|mm\s*\/\s*aa|caducidad|vencimiento)/.test(h) &&
        !/(month|mes|year|ano|año)/.test(h)
      );
    }) ?? null;

  const allControls: Array<HTMLInputElement | HTMLSelectElement> = [...inputs, ...selects];
  const expMonthInput =
    allControls.find((el) =>
      /(cc-exp-month|exp.?month|expiry.?month|mes.?caduc|card.?month)/.test(getFieldHints(el)),
    ) ?? null;
  const expYearInput =
    allControls.find((el) =>
      /(cc-exp-year|exp.?year|expiry.?year|ano.?caduc|año.?caduc|card.?year)/.test(getFieldHints(el)),
    ) ?? null;

  return {
    cardholderInput,
    numberInput,
    expMonthInput,
    expYearInput,
    expCombinedInput,
    cvvInput,
  };
}

/**
 * Rellena una tarjeta de pago en el formulario activo (estilo Bitwarden).
 */
export function fillCardFields(
  card: CardFillPayload,
  root: Document | ShadowRoot = document,
): boolean {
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
    const hints = getFieldHints(fields.expCombinedInput);
    const wantsFullYear =
      fields.expCombinedInput.maxLength >= 7 || /yyyy|aaaa/.test(hints);
    const yearPart = wantsFullYear
      ? card.expYear.length === 2
        ? `20${card.expYear}`
        : card.expYear
      : card.expYear.length === 4
        ? card.expYear.slice(-2)
        : card.expYear;
    fillInputSafely(fields.expCombinedInput, `${card.expMonth.padStart(2, "0")}/${yearPart}`);
    filledAny = true;
  }
  if (fields.expMonthInput && card.expMonth) {
    if (fields.expMonthInput instanceof HTMLSelectElement) {
      if (fillSelectSafely(fields.expMonthInput, card.expMonth)) filledAny = true;
    } else {
      fillInputSafely(fields.expMonthInput, card.expMonth.padStart(2, "0"));
      filledAny = true;
    }
  }
  if (fields.expYearInput && card.expYear) {
    if (fields.expYearInput instanceof HTMLSelectElement) {
      if (fillSelectSafely(fields.expYearInput, card.expYear)) filledAny = true;
    } else {
      const hints = getFieldHints(fields.expYearInput);
      const wantsShort =
        fields.expYearInput.maxLength === 2 ||
        (/\byy\b|\baa\b/.test(hints) && !/yyyy|aaaa/.test(hints));
      const formattedYear =
        wantsShort && card.expYear.length === 4 ? card.expYear.slice(-2) : card.expYear;
      fillInputSafely(fields.expYearInput, formattedYear);
      filledAny = true;
    }
  }
  if (fields.cvvInput && card.code) {
    fillInputSafely(fields.cvvInput, card.code);
    filledAny = true;
  }

  return filledAny;
}

export interface DetectedIdentityFields {
  firstNameInput: HTMLInputElement | null;
  lastNameInput: HTMLInputElement | null;
  fullNameInput: HTMLInputElement | null;
  emailInput: HTMLInputElement | null;
  phoneInput: HTMLInputElement | null;
  companyInput: HTMLInputElement | null;
  addressInput: HTMLInputElement | null;
  cityInput: HTMLInputElement | null;
  postalCodeInput: HTMLInputElement | null;
  countryInput: HTMLInputElement | HTMLSelectElement | null;
  taxIdInput: HTMLInputElement | null;
}

/**
 * Detecta campos de identidad personal o de facturacion en el documento.
 */
export function detectIdentityFields(root: Document | ShadowRoot = document): DetectedIdentityFields {
  const collected = collectControlsDeep(root);
  const inputs = collected.inputs.filter(
    (i) =>
      !i.disabled &&
      !i.readOnly &&
      i.type !== "password" &&
      i.type !== "hidden" &&
      i.type !== "checkbox" &&
      i.type !== "radio" &&
      isElementTrulyVisible(i),
  );
  const selects = collected.selects.filter((s) => !s.disabled && isElementTrulyVisible(s));

  const firstNameInput =
    inputs.find((i) =>
      /(given-name|first.?name|fname|nombre(?!.*completo|.*usuario|.*tarjeta))/.test(getFieldHints(i)),
    ) ?? null;
  const lastNameInput =
    inputs.find((i) =>
      /(family-name|last.?name|lname|surname|apellido)/.test(getFieldHints(i)),
    ) ?? null;
  const addressInput =
    inputs.find((i) =>
      /(street-address|address-line1|address1|direccion|dirección|domicilio|calle)/.test(getFieldHints(i)),
    ) ?? null;

  // Priorizar el mismo <form> que los campos propios de identidad para no colisionar con un formulario de login
  const identityForm = firstNameInput?.form ?? lastNameInput?.form ?? addressInput?.form ?? null;
  const scopedInputs = identityForm ? inputs.filter((i) => i.form === identityForm) : inputs;
  const scopedSelects = identityForm ? selects.filter((s) => s.form === identityForm) : selects;
  const pickInput = (pred: (i: HTMLInputElement) => boolean) =>
    scopedInputs.find(pred) ?? inputs.find(pred) ?? null;

  const fullNameInput = pickInput((i) => {
    if (i === firstNameInput || i === lastNameInput) return false;
    const ac = (i.autocomplete || "").toLowerCase();
    const h = getFieldHints(i);
    return ac === "name" || /(full.?name|nombre.?completo)/.test(h);
  });
  const emailInput = pickInput(
    (i) => i.type === "email" || /\b(email|e-mail|correo)\b/.test(getFieldHints(i)),
  );
  const phoneInput = pickInput(
    (i) => i.type === "tel" || /(phone|telefono|teléfono|mobile|movil|móvil)/.test(getFieldHints(i)),
  );
  const companyInput = pickInput((i) =>
    /(organization|company|empresa|compañia|compañía)/.test(getFieldHints(i)),
  );
  const cityInput = pickInput((i) =>
    /(address-level2|\bcity\b|ciudad|localidad|poblacion|población)/.test(getFieldHints(i)),
  );
  const postalCodeInput = pickInput((i) =>
    /(postal-code|postal|zip|codigo.?postal|código.?postal|\bcp\b)/.test(getFieldHints(i)),
  );
  const countryPool: Array<HTMLInputElement | HTMLSelectElement> = [
    ...scopedInputs,
    ...scopedSelects,
    ...inputs,
    ...selects,
  ];
  const countryInput =
    countryPool.find((el) => /(country|pais|país)/.test(getFieldHints(el))) ?? null;
  const taxIdInput = pickInput((i) =>
    /(\bnif\b|\bcif\b|\bdni\b|\bvat\b|tax.?id|identificacion.?fiscal)/.test(getFieldHints(i)),
  );

  return {
    firstNameInput,
    lastNameInput,
    fullNameInput,
    emailInput,
    phoneInput,
    companyInput,
    addressInput,
    cityInput,
    postalCodeInput,
    countryInput,
    taxIdInput,
  };
}

/**
 * Rellena datos de identidad personal en el formulario activo.
 */
export function fillIdentityFields(
  identity: IdentityInputPayload,
  root: Document | ShadowRoot = document,
): boolean {
  const fields = detectIdentityFields(root);
  let filledAny = false;
  const fullName = [identity.firstName, identity.lastName].filter(Boolean).join(" ").trim();

  if (fields.firstNameInput && identity.firstName) {
    fillInputSafely(fields.firstNameInput, identity.firstName);
    filledAny = true;
  }
  if (fields.lastNameInput && identity.lastName) {
    fillInputSafely(fields.lastNameInput, identity.lastName);
    filledAny = true;
  }
  if (fields.fullNameInput && fullName) {
    fillInputSafely(fields.fullNameInput, fullName);
    filledAny = true;
  }
  if (fields.emailInput && identity.email) {
    fillInputSafely(fields.emailInput, identity.email);
    filledAny = true;
  }
  if (fields.phoneInput && identity.phone) {
    fillInputSafely(fields.phoneInput, identity.phone);
    filledAny = true;
  }
  if (fields.companyInput && identity.company) {
    fillInputSafely(fields.companyInput, identity.company);
    filledAny = true;
  }
  if (fields.addressInput && identity.address1) {
    fillInputSafely(fields.addressInput, identity.address1);
    filledAny = true;
  }
  if (fields.cityInput && identity.city) {
    fillInputSafely(fields.cityInput, identity.city);
    filledAny = true;
  }
  if (fields.postalCodeInput && identity.postalCode) {
    fillInputSafely(fields.postalCodeInput, identity.postalCode);
    filledAny = true;
  }
  if (fields.countryInput && identity.country) {
    if (fields.countryInput instanceof HTMLSelectElement) {
      if (fillSelectSafely(fields.countryInput, identity.country)) filledAny = true;
    } else {
      fillInputSafely(fields.countryInput, identity.country);
      filledAny = true;
    }
  }
  if (fields.taxIdInput && identity.taxId) {
    fillInputSafely(fields.taxIdInput, identity.taxId);
    filledAny = true;
  }

  return filledAny;
}

/**
 * Rellena un codigo 2FA/TOTP tanto en campos unicos como en cuadriculas de 6-8 cajas separadas.
 */
export function fillTotpCode(
  code: string,
  root: Document | ShadowRoot = document,
  preferredAnchor?: HTMLInputElement | null,
): boolean {
  const clean = code.replace(/\s+/g, "").trim();
  if (!clean) return false;

  let fields = detectLoginFields(root, preferredAnchor);
  if (fields.totpMultiInputs.length < 4 && !fields.totpInput && preferredAnchor) {
    fields = detectLoginFields(root);
  }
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
