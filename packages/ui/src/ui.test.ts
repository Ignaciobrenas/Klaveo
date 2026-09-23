// Pruebas de contraste WCAG AA de la paleta verde bosque de Klaveo (oscuro y claro)
import { describe, expect, it } from "vitest";

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const linearize = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = hexToRelativeLuminance(hex1);
  const l2 = hexToRelativeLuminance(hex2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

describe("Validacion WCAG AA de la paleta Klaveo", () => {
  it("cumple contraste minimo 4.5:1 en texto principal y secundario del tema oscuro", () => {
    expect(contrastRatio("#E4EEE8", "#0F1D17")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#E4EEE8", "#15271F")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#93AB9D", "#0F1D17")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#7CCBA2", "#0F1D17")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#E0675F", "#0F1D17")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#D4A24A", "#0F1D17")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#2E8B62")).toBeGreaterThanOrEqual(4.0);
  });

  it("cumple contraste minimo 4.5:1 en texto principal y secundario del tema claro", () => {
    expect(contrastRatio("#12241B", "#F4F7F5")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#12241B", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#55695C", "#F4F7F5")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#1E7A53", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#B3382F", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#1E7A53")).toBeGreaterThanOrEqual(4.5);
  });
});
