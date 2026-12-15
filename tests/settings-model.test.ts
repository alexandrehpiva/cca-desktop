import { describe, expect, it } from "vitest";
import valuesFixture from "../contracts/fixtures/settings-get.v1.json" with { type: "json" };
import schemaFixture from "../contracts/fixtures/settings-schema.v1.json" with { type: "json" };
import { settingsSchemaReportSchema, settingsValuesReportSchema } from "../src/contracts/ccaSettings";
import {
  FieldProblem,
  groupSpecs,
  needsConfirmation,
  parseDraft,
  planChanges,
  SettingsSection,
} from "../src/features/settings/model";

const specs = settingsSchemaReportSchema.parse(schemaFixture).settings;
const saved = Object.fromEntries(
  settingsValuesReportSchema.parse(valuesFixture).settings.map((entry) => [entry.key, entry.value]),
);
const spec = (key: string) => {
  const found = specs.find((item) => item.key === key);
  if (found === undefined) throw new Error(`fixture lacks ${key}`);
  return found;
};

describe("settings schema from cca", () => {
  it("given the real schema fixture, when parsed, then every key keeps its limits and confirmation rule", () => {
    expect(spec("thresholdPercent")).toMatchObject({
      kind: "number",
      min: 1,
      max: 100,
      confirmation: "none",
    });
    expect(spec("wake.prompt").confirmation).toBe("required");
    expect(spec("autoSwap").confirmation).toEqual({ requiredFor: [true] });
  });

  it("given the schema, when grouped, then the main fields are in their sections and the rest is advanced", () => {
    const grouped = groupSpecs(specs);

    expect(grouped[SettingsSection.Auto].map((item) => item.key)).toEqual(["autoSwap"]);
    expect(grouped[SettingsSection.Leave].map((item) => item.key)).toEqual([
      "thresholdPercent",
      "ceilingPercent",
      "projectionHorizonMinutes",
      "projectionSafetyFactor",
      "minMinutesBetweenSwaps",
    ]);
    expect(grouped[SettingsSection.Week].map((item) => item.key)).toEqual([
      "harvestWeekHours",
      "burnExpiring",
      "harvestMinSlackPercent",
      "nearResetWeekHours",
    ]);
    expect(grouped[SettingsSection.Wake].map((item) => item.key)).toEqual([
      "wake.mode",
      "wake.maxSessions",
      "wake.prompt",
    ]);
    expect(grouped[SettingsSection.Advanced].some((item) => item.key === "nearResetFiveHourMinutes")).toBe(
      true,
    );
  });

  it("given a key the app does not know, when grouped, then it is advanced and keeps its read value", () => {
    const withNew = [
      ...specs,
      {
        key: "future.option",
        group: "auto-swap",
        kind: "text",
        description: "x",
        default: "a",
        confirmation: "none" as const,
      },
    ];

    const advanced = groupSpecs(withNew)[SettingsSection.Advanced];

    expect(advanced.map((item) => item.key)).toContain("future.option");
  });
});

describe("draft validation", () => {
  it.each([
    ["thresholdPercent", "500", FieldProblem.TooHigh],
    ["thresholdPercent", "0", FieldProblem.TooLow],
    ["thresholdPercent", "abc", FieldProblem.NotNumber],
    ["thresholdPercent", "  ", FieldProblem.Required],
    ["wake.maxSessions", "2.5", FieldProblem.NotWhole],
    ["preferClass", "other", FieldProblem.NotAllowed],
    ["wake.prompt", "", FieldProblem.Required],
  ])("given %s typed as %j, when parsed, then the field is pointed with %s", (key, text, problem) => {
    const result = parseDraft(spec(key), text);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.problem).toBe(problem);
  });

  it("given allowed values, when parsed, then they come back typed", () => {
    expect(parseDraft(spec("thresholdPercent"), "70")).toEqual({ ok: true, value: 70 });
    expect(parseDraft(spec("burnExpiring"), false)).toEqual({ ok: true, value: false });
    expect(parseDraft(spec("preferClass"), "personal")).toEqual({ ok: true, value: "personal" });
  });

  it("given a setting that gives cca more power, when checked, then only the powerful values need confirmation", () => {
    expect(needsConfirmation(spec("autoSwap"), true)).toBe(true);
    expect(needsConfirmation(spec("autoSwap"), false)).toBe(false);
    expect(needsConfirmation(spec("wake.mode"), "resume")).toBe(true);
    expect(needsConfirmation(spec("wake.mode"), "notify")).toBe(false);
    expect(needsConfirmation(spec("wake.prompt"), "go on")).toBe(true);
    expect(needsConfirmation(spec("thresholdPercent"), 70)).toBe(false);
  });
});

describe("planning the save", () => {
  it("given an invalid value among valid ones, when planned, then nothing is sent and every wrong field is named", () => {
    const plan = planChanges(specs, saved, {
      thresholdPercent: "500",
      "wake.maxSessions": "0",
      burnExpiring: false,
    });

    expect(plan.ok).toBe(false);
    expect(!plan.ok && Object.keys(plan.errors).sort()).toEqual(["thresholdPercent", "wake.maxSessions"]);
  });

  it("given untouched fields, when planned, then only what changed is sent, confirmed ones last", () => {
    const plan = planChanges(specs, saved, { autoSwap: true, thresholdPercent: "70", burnExpiring: true });

    expect(plan.ok && plan.changes.map((change) => change.spec.key)).toEqual([
      "thresholdPercent",
      "autoSwap",
    ]);
  });
});
