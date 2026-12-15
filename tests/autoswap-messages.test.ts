import { describe, expect, it } from "vitest";
import { AUTO_REASON_CODES, REJECTION_CODES } from "../src/contracts/autoSwap";
import { autoSwapMessagesFor } from "../src/features/autoswap/messages";
import { clockLeft, durationText, modeText, reasonText, rejectionText } from "../src/features/autoswap/model";
import { Locale } from "../src/i18n";

const LOCALES = [Locale.PtBr, Locale.En];
const time = (locale: Locale) => ({ locale, now: new Date("2026-12-15T14:00:00.000Z"), timeZone: "UTC" });

describe("automatic swap texts (AC-38)", () => {
  it.each(LOCALES)(
    "given every reason code in %s, when mapped, then the text is plain and never the raw code",
    (locale) => {
      const messages = autoSwapMessagesFor(locale);

      for (const code of AUTO_REASON_CODES) {
        const text = reasonText(messages, code);
        expect(text.trim(), code).not.toBe("");
        expect(text, code).not.toContain(code);
        expect(text, code).not.toBe(messages.reasons.unknown);
      }
    },
  );

  it.each(LOCALES)(
    "given every rejection code in %s, when mapped, then the text is plain and never the raw code",
    (locale) => {
      const messages = autoSwapMessagesFor(locale);

      for (const code of REJECTION_CODES) {
        const text = rejectionText(messages, code, time(locale));
        expect(text.trim(), code).not.toBe("");
        expect(text, code).not.toContain(code);
        expect(text, code).not.toBe(messages.rejections.unknown);
      }
    },
  );

  it.each(LOCALES)(
    "given codes this app does not know in %s, when mapped, then the generic text shows, not the code",
    (locale) => {
      const messages = autoSwapMessagesFor(locale);

      expect(reasonText(messages, "future-reason-code")).toBe(messages.reasons.unknown);
      expect(reasonText(messages, null)).toBe(messages.reasons.unknown);
      expect(rejectionText(messages, "future-rejection", time(locale))).toBe(messages.rejections.unknown);
    },
  );

  it("given a blocked rejection with the end instant, when mapped, then the time is in the text", () => {
    const messages = autoSwapMessagesFor(Locale.PtBr);

    const text = rejectionText(messages, "blocked-until 2026-12-15T16:10:00.000Z", time(Locale.PtBr));

    expect(text).toContain("16:10");
    expect(rejectionText(messages, "blocked", time(Locale.PtBr))).toBe(messages.rejections.blocked);
  });

  it("given the modes, when named, then pt and en have the four names and an unknown mode is generic", () => {
    const pt = autoSwapMessagesFor(Locale.PtBr);
    const en = autoSwapMessagesFor(Locale.En);

    expect(["default", "balance", "notify-only", "priority"].map((mode) => modeText(pt, mode))).toEqual([
      "Padrão",
      "Balancear",
      "Só avisar",
      "Prioridade",
    ]);
    expect(["default", "balance", "notify-only", "priority"].map((mode) => modeText(en, mode))).toEqual([
      "Default",
      "Balance",
      "Notify only",
      "Priority",
    ]);
    expect(modeText(pt, "future-mode")).toBe(pt.modes.unknown);
  });

  it.each([
    [38, "38 s"],
    [240, "4 min"],
    [8400, "2 h 20 min"],
    [7200, "2 h"],
    [-5, "0 s"],
  ])("given %s seconds, when written, then it is %s", (seconds, text) => {
    expect(durationText(autoSwapMessagesFor(Locale.PtBr), seconds)).toBe(text);
  });

  it("given the seconds left of a priority, when written as a clock, then it is hh:mm, whole minutes", () => {
    expect(clockLeft(13271)).toBe("03:41");
    expect(clockLeft(0)).toBe("00:00");
  });
});
