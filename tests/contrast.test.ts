import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/ui/tokens.css", "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const tokens: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    if (name !== undefined && value !== undefined) tokens[name] = value;
  }
  return tokens;
}

const themes = { light: block(":root"), dark: block(':root[data-theme="dark"]') };

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function ratio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** [primeiro plano, fundo, mínimo]: 4,5 para texto (AA); 3 para elementos de interface (WCAG 1.4.11). */
const PAIRS: readonly [string, string, number][] = [
  ["text", "bg", 4.5],
  ["text", "surface", 4.5],
  ["text", "surface-2", 4.5],
  ["text-muted", "bg", 4.5],
  ["text-muted", "surface", 4.5],
  ["text-muted", "surface-2", 4.5],
  ["text-muted", "surface-3", 4.5],
  ["accent-text", "surface", 4.5],
  ["accent-text", "bg", 4.5],
  ["accent-contrast", "accent", 4.5],
  ["ok-text", "surface", 4.5],
  ["warn-text", "surface", 4.5],
  ["danger-text", "surface", 4.5],
  ["danger-contrast", "danger", 4.5],
  ["border-strong", "surface", 3],
  ["border-strong", "bg", 3],
  ["ok", "surface-3", 3],
  ["warn", "surface-3", 3],
  ["danger", "surface-3", 3],
  ["accent", "surface", 3],
  ["focus-ring", "surface", 3],
  ["focus-ring", "bg", 3],
];

describe("design tokens contrast", () => {
  it("given both themes, when the tokens are read, then both define the same names", () => {
    expect(Object.keys(themes.dark).sort()).toEqual(Object.keys(themes.light).sort());
  });

  for (const [theme, tokens] of Object.entries(themes)) {
    it.each(PAIRS)(
      `given the ${theme} theme, when %s is placed on %s, then the contrast is at least %s`,
      (foreground, background, minimum) => {
        const fg = tokens[foreground];
        const bg = tokens[background];
        expect(fg, foreground).toBeDefined();
        expect(bg, background).toBeDefined();
        expect(ratio(fg ?? "", bg ?? "")).toBeGreaterThanOrEqual(minimum);
      },
    );
  }
});
