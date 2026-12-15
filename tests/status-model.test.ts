import { describe, expect, it } from "vitest";
import { SampleVariant, sampleReport } from "../src/dev/statusSample";
import { formatAge, formatMoment } from "../src/features/status/format";
import { oldestAgeMinutes, readAccounts, STALE_AFTER_MINUTES } from "../src/features/status/model";
import { Locale } from "../src/i18n";

const NOW = new Date("2026-03-02T12:00:00.000Z");

describe("status model", () => {
  it("given several accounts with one in use, when read, then the active one comes first and the rest keep the order", () => {
    const readings = readAccounts(sampleReport(NOW), NOW);

    expect(readings.map((r) => r.id)).toEqual(["conta-a", "conta-b", "conta-c", "conta-d", "conta-e"]);
    expect(readings.filter((r) => r.active).map((r) => r.id)).toEqual(["conta-a"]);
  });

  it("given the active account is not the first listed, when read, then it is moved to the top", () => {
    const report = sampleReport(NOW);
    const reordered = { ...report, slot: { activeAccountId: "conta-c", changedAt: null } };

    expect(readAccounts(reordered, NOW)[0]?.id).toBe("conta-c");
  });

  it("given a measured account, when read, then it carries both percentages and the renewal moments", () => {
    const [active] = readAccounts(sampleReport(NOW), NOW);

    expect(active?.fiveHour?.percent).toBe(42);
    expect(active?.weekly?.percent).toBe(18.5);
    expect(active?.fiveHour?.resetsAt?.toISOString()).toBe("2026-03-02T15:00:00.000Z");
    expect(active?.fiveHour?.renewed).toBe(false);
  });

  it("given a cca that reports the effective headroom, when read, then each reading carries it and an account without measure carries null", () => {
    const readings = readAccounts(sampleReport(NOW), NOW);

    expect(readings.find((r) => r.id === "conta-a")?.effectiveSlackPercent).toBe(58);
    expect(readings.find((r) => r.id === "conta-b")?.effectiveSlackPercent).toBe(0);
    expect(readings.find((r) => r.id === "conta-c")?.effectiveSlackPercent).toBeNull();
  });

  it("given an older cca that does not report it, when read, then the field is absent, not a made-up number", () => {
    const readings = readAccounts(sampleReport(NOW, SampleVariant.TotalLegacy), NOW);

    expect(readings.every((r) => r.effectiveSlackPercent === undefined)).toBe(true);
  });

  it.each(["conta-c", "conta-d", "conta-e"])(
    "given %s has no usable measure, when read, then it shows no number at all",
    (id) => {
      const reading = readAccounts(sampleReport(NOW), NOW).find((r) => r.id === id);

      expect(reading?.fiveHour).toBeNull();
      expect(reading?.weekly).toBeNull();
      expect(reading?.ageMinutes).toBeNull();
    },
  );

  it("given a different identity that still carries old numbers, when read, then the numbers are dropped", () => {
    const report = sampleReport(NOW);
    const first = report.accounts[0];
    if (first === undefined) throw new Error("sample has accounts");
    const mismatched = { ...report, accounts: [{ ...first, state: "identity-mismatch" as const }] };

    const [reading] = readAccounts(mismatched, NOW);

    expect(reading?.fiveHour).toBeNull();
    expect(reading?.weekly).toBeNull();
  });

  it("given a measure older than five minutes, when read, then its age is reported; a fresh one is not", () => {
    const readings = readAccounts(sampleReport(NOW), NOW);

    expect(readings.find((r) => r.id === "conta-a")?.ageMinutes).toBeNull();
    expect(readings.find((r) => r.id === "conta-b")?.ageMinutes).toBe(12);
    expect(oldestAgeMinutes(readings)).toBe(12);
    expect(STALE_AFTER_MINUTES).toBe(5);
  });

  it("given a window whose renewal already passed, when read, then it is flagged as renewed", () => {
    const later = new Date(NOW.getTime() + 4 * 3_600_000);

    const [active] = readAccounts(sampleReport(NOW), later);

    expect(active?.fiveHour?.renewed).toBe(true);
    expect(active?.weekly?.renewed).toBe(false);
  });

  it("given an empty report, when read, then there is nothing to show", () => {
    const empty = { ...sampleReport(NOW), accounts: [], slot: null };

    expect(readAccounts(empty, NOW)).toEqual([]);
    expect(oldestAgeMinutes([])).toBeNull();
  });
});

describe("status format", () => {
  it("given a moment today, when formatted, then only the time shows; another day adds the weekday", () => {
    const today = new Date("2026-03-02T15:00:00.000Z");
    const later = new Date("2026-03-04T09:00:00.000Z");

    expect(formatMoment(today, NOW, Locale.En, "UTC")).toBe("03:00 PM");
    expect(formatMoment(later, NOW, Locale.En, "UTC")).toContain("Wed");
    expect(formatMoment(today, NOW, Locale.PtBr, "UTC")).toBe("15:00");
  });

  it.each([
    [12, Locale.PtBr, "há 12 min"],
    [180, Locale.PtBr, "há 3 h"],
    [60 * 49, Locale.PtBr, "há 2 dias"],
  ])("given %i minutes, when the age is formatted in %s, then it reads %s", (minutes, locale, expected) => {
    expect(formatAge(minutes, locale).replace(/\u00a0/g, " ")).toBe(expected);
  });
});
