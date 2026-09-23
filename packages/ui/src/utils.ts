// Utilidad de composicion de clases Tailwind y gestion de tema (oscuro, claro, sistema)
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export type ThemeMode = "dark" | "light" | "system";

const THEME_STORAGE_KEY = "klaveo-theme";

/**
 * Resuelve el tema efectivo ("dark" | "light") segun el modo elegido y las preferencias del sistema.
 */
export function resolveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return "dark";
}

/**
 * Aplica el tema al documento actual sincronizando data-theme y meta[name="color-scheme"].
 */
export function applyTheme(mode: ThemeMode): "dark" | "light" {
  const resolved = resolveTheme(mode);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "color-scheme";
      document.head.appendChild(meta);
    }
    meta.content = mode === "system" ? "light dark" : resolved;
  }
  try {
    if (typeof localStorage !== "undefined") {
      if (mode === "system") {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, mode);
      }
    }
  } catch {
    // Ignorar cuando el almacenamiento local esta restringido
  }
  return resolved;
}

/**
 * Lee el modo de tema guardado o devuelve "dark" como valor por defecto de Klaveo.
 */
export function loadStoredTheme(): ThemeMode {
  try {
    if (typeof localStorage !== "undefined") {
      const value = localStorage.getItem(THEME_STORAGE_KEY);
      if (value === "light" || value === "dark" || value === "system") {
        return value;
      }
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return "dark";
}
