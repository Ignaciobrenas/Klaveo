// Captura local de codigos QR 2FA (otpauth:// y otpauth-migration://) desde imagenes, canvas, SVG y enlaces de la pagina
import jsQR from "jsqr";

const OTPAUTH_PREFIX_REGEX = /(otpauth(?:-migration)?:\/\/[^\s"'<>]+)/gi;

/**
 * Extrae URIs otpauth:// o otpauth-migration:// validas de una cadena de texto arbitraria.
 */
export function extractOtpUrisFromText(text: string): string[] {
  const found = new Set<string>();
  const matches = text.match(OTPAUTH_PREFIX_REGEX);
  if (!matches) return [];
  for (const m of matches) {
    const clean = m.trim().replace(/[),.;]+$/, "");
    if (clean.startsWith("otpauth://") || clean.startsWith("otpauth-migration://")) {
      found.add(clean);
    }
  }
  return Array.from(found);
}

/**
 * Comprueba si un elemento visual tiene dimensiones minimas razonables para albergar un QR.
 */
function hasQrDimensions(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width >= 60 && rect.height >= 60 && rect.width <= 1200 && rect.height <= 1200;
}

/**
 * Decodifica un canvas HTML mediante jsQR si no esta bloqueado por origen cruzado.
 */
function decodeCanvasElement(canvas: HTMLCanvasElement): string | null {
  if (canvas.width < 40 || canvas.height < 40) return null;
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: "attemptBoth",
    });
    return decoded?.data ?? null;
  } catch {
    // Canvas contaminado por CORS: ignorar de forma segura
    return null;
  }
}

/**
 * Renderiza una imagen HTML ya cargada en un canvas temporal y busca un codigo QR.
 */
function decodeImageElement(img: HTMLImageElement): string | null {
  if (!img.complete || img.naturalWidth < 40 || img.naturalHeight < 40) return null;
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return decodeCanvasElement(canvas);
  } catch {
    return null;
  }
}

/**
 * Serializa un elemento SVG en linea a una imagen temporal y lo decodifica con jsQR.
 */
async function decodeSvgElement(svg: SVGSVGElement): Promise<string | null> {
  try {
    const rect = svg.getBoundingClientRect();
    const width = Math.max(160, Math.min(512, Math.round(rect.width || 240)));
    const height = Math.max(160, Math.min(512, Math.round(rect.height || 240)));
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("svg_decode_error"));
        el.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return decodeCanvasElement(canvas);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

/**
 * Decodifica URIs otpauth:// o otpauth-migration:// desde una imagen local (File o Blob pegado).
 */
export async function decodeOtpUrisFromImageBlob(blob: Blob): Promise<string[]> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image_decode_error"));
      el.src = url;
    });
    const decoded = decodeImageElement(img);
    return decoded ? extractOtpUrisFromText(decoded) : [];
  } catch {
    return [];
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Escanea la pagina activa en busca de codigos QR 2FA (img, canvas, svg) o enlaces otpauth://.
 * Todo el procesamiento es 100 % local y nunca envia capturas fuera del navegador.
 */
export async function scanPageForTwoFactorQr(doc: Document = document): Promise<string[]> {
  const results = new Set<string>();

  const registerIfOtp = (raw: string | null) => {
    if (!raw) return;
    for (const uri of extractOtpUrisFromText(raw)) {
      results.add(uri);
    }
  };

  // 1. Enlaces directos otpauth:// o otpauth-migration://
  const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href^="otpauth"]'));
  for (const link of links) {
    registerIfOtp(link.href);
  }

  // 2. Elementos <canvas> visibles
  const canvases = Array.from(doc.querySelectorAll<HTMLCanvasElement>("canvas")).filter(hasQrDimensions);
  for (const canvas of canvases) {
    registerIfOtp(decodeCanvasElement(canvas));
  }

  // 3. Elementos <img> visibles (incluyendo data:image/png;base64 y QR servidos del mismo origen)
  const images = Array.from(doc.querySelectorAll<HTMLImageElement>("img")).filter(hasQrDimensions);
  for (const img of images) {
    registerIfOtp(decodeImageElement(img));
  }

  // 4. Elementos <svg> en linea visibles (usados por GitHub, Cloudflare, Stripe, etc.)
  if (results.size === 0) {
    const svgs = Array.from(doc.querySelectorAll<SVGSVGElement>("svg"))
      .filter(hasQrDimensions)
      .slice(0, 12);
    for (const svg of svgs) {
      registerIfOtp(await decodeSvgElement(svg));
      if (results.size > 0) break;
    }
  }

  return Array.from(results);
}
