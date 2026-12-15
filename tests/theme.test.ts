import { describe, expect, it } from "vitest";
import { hashForSection, SECTIONS, sectionFromHash } from "../src/app/sections";
import { resolveTheme, ThemePreference } from "../src/app/useTheme";

describe("theme", () => {
  it.each([
    [ThemePreference.System, true, "dark"],
    [ThemePreference.System, false, "light"],
    [ThemePreference.Light, true, "light"],
    [ThemePreference.Dark, false, "dark"],
  ] as const)(
    "given %s and system dark=%s, when resolved, then it is %s",
    (preference, systemDark, expected) => {
      expect(resolveTheme(preference, systemDark)).toBe(expected);
    },
  );
});

describe("section routes", () => {
  it("given every section, when its hash is built and read back, then it is the same section", () => {
    for (const { id } of SECTIONS) expect(sectionFromHash(hashForSection(id))).toBe(id);
  });

  it.each(["", "#", "#/unknown", "#/design/extra"])(
    "given the hash %j, when read, then it falls back to accounts",
    (hash) => {
      expect(sectionFromHash(hash)).toBe("accounts");
    },
  );
});
