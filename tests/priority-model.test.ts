import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DurationProblem, PriorityEndReason } from "../src/contracts/priority";
import { priorityEn } from "../src/features/priority/i18n.en";
import { priorityPtBR } from "../src/features/priority/i18n.pt-BR";
import { endReasonText } from "../src/features/priority/messages";
import {
  endDay,
  fieldsOf,
  formatCountdown,
  formatRemaining,
  isRecentEnd,
  isWarning,
  readFields,
  secondsUntil,
  untilText,
} from "../src/features/priority/model";

const priorityCss = readFileSync("src/features/priority/priority.css", "utf8");

function flatten(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
  );
}

describe("the duration the person types (AC-47)", () => {
  it.each([
    ["05", "00", 300],
    ["00", "15", 15],
    ["72", "00", 4320],
    ["1", "5", 65],
  ])("given %s:%s, when read, then it is %i minutes", (hours, minutes, expected) => {
    expect(readFields({ hours, minutes })).toEqual({ ok: true, minutes: expected });
  });

  it.each([
    ["00", "14", DurationProblem.TooShort],
    ["72", "01", DurationProblem.TooLong],
    ["", "00", DurationProblem.Invalid],
    ["01", "60", DurationProblem.Invalid],
    ["-1", "00", DurationProblem.Invalid],
  ])("given %s:%s, when read, then the problem is %s", (hours, minutes, problem) => {
    expect(readFields({ hours, minutes })).toEqual({ ok: false, problem });
  });

  it("given the default, when split in fields, then it is 05 and 00", () => {
    expect(fieldsOf(300)).toEqual({ hours: "05", minutes: "00" });
  });
});

describe("the local countdown (AC-49)", () => {
  const until = "2026-12-15T19:02:11.000Z";
  const at = (iso: string) => Date.parse(iso);

  it("given the deadline, when time passes, then the seconds go down and never below zero", () => {
    expect(secondsUntil(until, at("2026-12-15T19:02:00.000Z"))).toBe(11);
    expect(secondsUntil(until, at("2026-12-15T19:02:10.500Z"))).toBe(1);
    expect(secondsUntil(until, at("2026-12-15T19:03:00.000Z"))).toBe(0);
    expect(secondsUntil("not a date", 0)).toBe(0);
  });

  it("given the limit of 15 minutes, when checked, then 15 minutes is a warning and 15 minutes and a second is not", () => {
    expect(isWarning(900)).toBe(true);
    expect(isWarning(901)).toBe(false);
  });

  it("given seconds, when formatted, then the countdown has seconds and the phrase form has only minutes", () => {
    expect(formatCountdown(13271)).toBe("03:41:11");
    expect(formatCountdown(59)).toBe("00:00:59");
    expect(formatRemaining(13271)).toBe("03:42");
    expect(formatRemaining(0)).toBe("00:00");
  });

  it("given two instants in a time zone, when compared, then the end day is today, tomorrow or later by that zone's calendar", () => {
    const now = new Date("2026-12-15T23:30:00Z");
    expect(endDay(new Date("2026-12-15T23:59:00Z"), now, "UTC")).toBe("today");
    expect(endDay(new Date("2026-12-16T00:30:00Z"), now, "UTC")).toBe("tomorrow");
    expect(endDay(new Date("2026-12-16T00:30:00Z"), now, "America/Sao_Paulo")).toBe("today");
    expect(endDay(new Date("2026-12-18T10:00:00Z"), now, "UTC")).toBe("later");
  });

  it("given an end instant, when checked against a day, then only ends from the last 24 hours are recent", () => {
    const now = Date.parse("2026-12-15T20:00:00Z");
    expect(isRecentEnd("2026-12-15T12:00:00Z", now)).toBe(true);
    expect(isRecentEnd("2026-12-14T19:00:00Z", now)).toBe(false);
    expect(isRecentEnd("garbage", now)).toBe(false);
  });

  it("given a renewal, when asked how long, then it is in hours, or minutes under an hour", () => {
    const now = Date.parse("2026-12-15T17:00:00Z");
    expect(untilText("2026-12-15T23:00:00Z", now)).toEqual({ unit: "hours", value: 6 });
    expect(untilText("2026-12-15T17:40:00Z", now)).toEqual({ unit: "minutes", value: 40 });
  });
});

describe("the texts of the priority (AC-49)", () => {
  it("given both catalogs, when compared, then they have the same keys and no empty text", () => {
    const english = flatten(priorityEn);
    const portuguese = flatten(priorityPtBR);

    expect(portuguese.map(([key]) => key)).toEqual(english.map(([key]) => key));
    expect([...english, ...portuguese].every(([, text]) => text.trim() !== "")).toBe(true);
  });

  it.each([
    ["pt", priorityPtBR],
    ["en", priorityEn],
  ])(
    "given the %s catalog, when every end reason is asked, then each has its own text and an unknown one falls back",
    (_name, messages) => {
      const texts = Object.values(PriorityEndReason).map((reason) => endReasonText(messages, reason));

      expect(new Set(texts).size).toBe(Object.values(PriorityEndReason).length);
      expect(texts).not.toContain(messages.ended.unknown);
      expect(endReasonText(messages, "a-reason-from-the-future")).toBe(messages.ended.unknown);
      expect(texts.every((text) => text.includes("{name}"))).toBe(true);
    },
  );
});

describe("the tray marks do not overflow (AC-51)", () => {
  it("given the row mark and the status line, when styled, then they take their own line and never exceed the row", () => {
    const body = (selector: string) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const found = new RegExp(`(?:^|\\}|\\*/)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(priorityCss);
      if (found === null) throw new Error(`rule not found: ${selector}`);
      return found[1] ?? "";
    };

    expect(body(".priority-rowmark")).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(body(".priority-rowmark,\n.priority-line")).toMatch(/max-width:\s*100%/);
    expect(body(".priority-line")).toMatch(/\bwidth:\s*100%/);
    expect(body(".priority-line")).toMatch(/overflow-wrap:\s*anywhere/);
  });
});
