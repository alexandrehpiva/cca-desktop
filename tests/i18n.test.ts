import { describe, expect, it } from "vitest";
import { Locale, messagesFor, resolveLocale } from "../src/i18n";

describe("locale", () => {
  it.each([
    [["pt-PT", "en-US"], Locale.PtBr],
    [["fr-FR", "en-GB"], Locale.En],
    [["ja-JP"], Locale.En],
  ])("given the preferences %j, when resolved, then picks %s", (preferred, expected) => {
    expect(resolveLocale(preferred)).toBe(expected);
  });

  it("given both catalogs, when compared, then they have the same keys and no empty text", () => {
    const flatten = (node: object, prefix = ""): [string, string][] =>
      Object.entries(node).flatMap(([key, value]) =>
        typeof value === "string" ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
      );
    const english = flatten(messagesFor(Locale.En));
    const portuguese = flatten(messagesFor(Locale.PtBr));

    expect(portuguese.map(([key]) => key)).toEqual(english.map(([key]) => key));
    expect([...english, ...portuguese].every(([, text]) => text.trim() !== "")).toBe(true);
  });
});
