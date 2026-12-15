import { describe, expect, it } from "vitest";
import valuesFixture from "../contracts/fixtures/settings-get-modes.v1.json" with { type: "json" };
import schemaFixture from "../contracts/fixtures/settings-schema-modes.v1.json" with { type: "json" };
import { settingsSchemaReportSchema, settingsValuesReportSchema } from "../src/contracts/ccaSettings";
import { FieldProblem, parseDraft, planChanges, toDraft } from "../src/features/settings/model";
import { AutoModeId, availableModes, detectMode, modeDrafts } from "../src/features/settings/modes";
import { stepWindow, weekShare } from "../src/features/settings/weekWindow";

const specs = settingsSchemaReportSchema.parse(schemaFixture).settings;
const saved = Object.fromEntries(
  settingsValuesReportSchema.parse(valuesFixture).settings.map((entry) => [entry.key, entry.value]),
);
const spec = (key: string) => {
  const found = specs.find((item) => item.key === key);
  if (found === undefined) throw new Error(`fixture lacks ${key}`);
  return found;
};
const drafts = () =>
  Object.fromEntries(
    specs.flatMap((item) =>
      saved[item.key] === undefined ? [] : [[item.key, toDraft(item, saved[item.key] as never)]],
    ),
  );
const ALL = ["auto-explain", "week-expiry", "auto-modes"];

describe("week window rules (W1, W2, W3)", () => {
  it.each(["5", "10", "15", "100"])("given %s hours, when parsed, then it is accepted", (hours) => {
    for (const key of ["harvestWeekHours", "nearResetWeekHours"]) {
      expect(parseDraft(spec(key), hours)).toEqual({ ok: true, value: Number(hours) });
    }
  });

  it("given 0 hours on the harvest window, when parsed, then it says to turn the switch off instead", () => {
    const parsed = parseDraft(spec("harvestWeekHours"), "0");

    expect(!parsed.ok && parsed.error.problem).toBe(FieldProblem.ZeroWindow);
  });

  it.each(["7", "12", "13"])(
    "given %s hours, when parsed, then the multiples of 5 are asked for",
    (hours) => {
      const parsed = parseDraft(spec("harvestWeekHours"), hours);

      expect(!parsed.ok && parsed.error).toEqual({ problem: FieldProblem.NotStep, min: 5, step: 5 });
    },
  );

  it("given 4 hours, when parsed, then the minimum is named", () => {
    const parsed = parseDraft(spec("nearResetWeekHours"), "4");

    expect(!parsed.ok && parsed.error).toEqual({ problem: FieldProblem.TooLow, min: 5 });
  });

  it("given a null maximum from cca, when a huge window is parsed, then nothing caps it", () => {
    expect(spec("harvestWeekHours").max).toBeUndefined();
    expect(parseDraft(spec("harvestWeekHours"), "5000")).toEqual({ ok: true, value: 5000 });
  });

  it("given an invalid window among changes, when planned, then nothing is sent (AC-46)", () => {
    const plan = planChanges(specs, saved, { ...drafts(), harvestWeekHours: "12", thresholdPercent: "70" });

    expect(plan.ok).toBe(false);
  });

  it("given the stepper, when moving from 12, then it lands on the next multiple and never under the minimum", () => {
    expect(stepWindow(12, 1, 5, 5)).toBe(15);
    expect(stepWindow(12, -1, 5, 5)).toBe(10);
    expect(stepWindow(5, -1, 5, 5)).toBe(5);
    expect(stepWindow(15, 1, 5, 5)).toBe(20);
  });

  it("given 15 hours, when its share is computed, then it is 8.9% of the 168 h week", () => {
    expect(weekShare(15)).toBe(8.9);
  });
});

describe("modes (AC-43, W11)", () => {
  it("given the saved defaults, when detected, then the mode is Default", () => {
    expect(detectMode(specs, drafts(), availableModes(specs, ALL))).toBe(AutoModeId.Default);
  });

  it.each([
    [AutoModeId.Max, { thresholdPercent: 90, ceilingPercent: 98 }],
    [AutoModeId.Cautious, { thresholdPercent: 70, projectionHorizonMinutes: 15 }],
    [AutoModeId.Balance, { autoMode: "balance" }],
    [AutoModeId.NotifyOnly, { notifyOnly: true }],
  ] as const)(
    "given the defaults, when %s is chosen, then exactly its keys are written",
    (mode, expected) => {
      const patch = { ...drafts(), ...modeDrafts(mode, specs) };

      const plan = planChanges(specs, saved, patch);

      expect(
        plan.ok && Object.fromEntries(plan.changes.map((change) => [change.spec.key, change.value])),
      ).toEqual(expected);
      expect(detectMode(specs, patch, availableModes(specs, ALL))).toBe(mode);
    },
  );

  it("given the week switch off and a window of 20, when any mode is chosen, then neither is touched", () => {
    const base = { ...drafts(), weekExpiryEnabled: false, harvestWeekHours: "20", nearResetWeekHours: "25" };
    for (const mode of [
      AutoModeId.Default,
      AutoModeId.Max,
      AutoModeId.Cautious,
      AutoModeId.Balance,
      AutoModeId.NotifyOnly,
    ] as const) {
      const patch = modeDrafts(mode, specs);

      expect(
        Object.keys(patch).some((key) =>
          ["weekExpiryEnabled", "harvestWeekHours", "nearResetWeekHours"].includes(key),
        ),
      ).toBe(false);
      expect({ ...base, ...patch }.harvestWeekHours).toBe("20");
    }
  });

  it("given values that match no mode, when detected, then it is Custom", () => {
    expect(detectMode(specs, { ...drafts(), thresholdPercent: "77" }, availableModes(specs, ALL))).toBe(
      AutoModeId.Custom,
    );
  });

  it("given a cca without auto-modes, when the modes are listed, then Balance and Only tell me are hidden", () => {
    expect(availableModes(specs, ["auto-explain"])).toEqual([
      AutoModeId.Default,
      AutoModeId.Max,
      AutoModeId.Cautious,
    ]);
    expect(availableModes(specs, ALL)).toContain(AutoModeId.Balance);
  });
});
