import { describe, expect, it } from "vitest";
import decisions from "../contracts/fixtures/auto-decisions.v1.json" with { type: "json" };
import decisionsEmpty from "../contracts/fixtures/auto-decisions-empty.v1.json" with { type: "json" };
import simulateKeep from "../contracts/fixtures/auto-simulate-keep-burn-expiring.v1.json" with {
  type: "json",
};
import simulateSwap from "../contracts/fixtures/auto-simulate-swap.v1.json" with { type: "json" };
import simulateWait from "../contracts/fixtures/auto-simulate-wait.v1.json" with { type: "json" };
import simulateWith from "../contracts/fixtures/auto-simulate-with.v1.json" with { type: "json" };
import statusDefault from "../contracts/fixtures/auto-status-default-mode.v1.json" with { type: "json" };
import statusPriority from "../contracts/fixtures/auto-status-priority-mode.v1.json" with { type: "json" };
import statusRunning from "../contracts/fixtures/auto-status-running.v1.json" with { type: "json" };
import prioHolding from "../contracts/fixtures/priority-status-holding.v1.json" with { type: "json" };
import prioNone from "../contracts/fixtures/priority-status-none.v1.json" with { type: "json" };
import prioRelaying from "../contracts/fixtures/priority-status-relaying.v1.json" with { type: "json" };
import prioWaiting from "../contracts/fixtures/priority-status-waiting.v1.json" with { type: "json" };
import settingsGetModes from "../contracts/fixtures/settings-get-modes.v1.json" with { type: "json" };
import settingsSchemaModes from "../contracts/fixtures/settings-schema-modes.v1.json" with { type: "json" };
import swapLog from "../contracts/fixtures/swap-log.v1.json" with { type: "json" };
import swapLogReasons from "../contracts/fixtures/swap-log-reason-code.v1.json" with { type: "json" };
import {
  AUTO_REASON_CODES,
  AutoMode,
  AutoNoticeCode,
  autoStatusExtendedSchema,
  decisionsReportSchema,
  reasonOrFallback,
  rejectionOrFallback,
  simulationReportSchema,
  UNKNOWN_REASON,
} from "../src/contracts/autoSwap";
import {
  SettingKey,
  settingsSchemaReportSchema,
  settingsValuesReportSchema,
} from "../src/contracts/ccaSettings";
import {
  DurationProblem,
  formatHoursMinutes,
  knownEndReason,
  PriorityPhase,
  PriorityWaitingKind,
  parseHoursMinutes,
  priorityStatusSchema,
} from "../src/contracts/priority";
import { swapLogSchema } from "../src/contracts/swapLog";

describe("decisions contract", () => {
  it("given the fixture of cca auto decisions, when parsed, then every entry keeps its action, reason code and rejections", () => {
    const report = decisionsReportSchema.parse(decisions);

    expect(report.decisions).toHaveLength(11);
    expect(report.decisions[0]).toMatchObject({ action: "swap", reason: "exit-threshold", applied: true });
    expect(report.decisions[0]?.rejected?.map((entry) => entry.reason)).toEqual([
      "lower-ranked",
      "below-min-slack",
    ]);
    expect(report.decisions.some((entry) => entry.origin === undefined)).toBe(true);
    expect(report.decisions.some((entry) => entry.worstPercent === null)).toBe(true);
  });

  it("given a history with nothing yet, when parsed, then the list is empty", () => {
    expect(decisionsReportSchema.parse(decisionsEmpty).decisions).toEqual([]);
  });

  it("given an entry with a field this app does not know, when parsed, then it is tolerated", () => {
    const withExtra = { ...decisions, decisions: [{ ...decisions.decisions[0], futureField: { a: 1 } }] };

    expect(decisionsReportSchema.safeParse(withExtra).success).toBe(true);
  });

  it("given an entry without the reason or a report with another version, when parsed, then it is rejected", () => {
    const { reason: _reason, ...noReason } = decisions.decisions[0] as Record<string, unknown>;

    expect(decisionsReportSchema.safeParse({ ...decisions, decisions: [noReason] }).success).toBe(false);
    expect(decisionsReportSchema.safeParse({ ...decisions, version: 2 }).success).toBe(false);
    expect(decisionsReportSchema.safeParse({ version: 1, decisions: "none" }).success).toBe(false);
  });
});

describe("reason codes", () => {
  it("given the list of codes of the contract, when checked, then it has no duplicates and carries the new ones", () => {
    expect(new Set(AUTO_REASON_CODES).size).toBe(AUTO_REASON_CODES.length);
    for (const code of [
      "balance-spread",
      "priority-hold",
      "priority-enter",
      "priority-return",
      "priority-ended",
      "priority-blocked-by-folder",
      "guard-paused",
      "exit-threshold",
    ]) {
      expect(AUTO_REASON_CODES).toContain(code);
    }
  });

  it("given every code of the fixtures but one, when mapped, then each is known; the unknown one falls back", () => {
    const codes = decisions.decisions.map((entry) => entry.reason);

    expect(codes.filter((code) => reasonOrFallback(code) === UNKNOWN_REASON)).toEqual(["future-reason-code"]);
    expect(reasonOrFallback("exit-ceiling")).toBe("exit-ceiling");
    expect(reasonOrFallback(null)).toBe(UNKNOWN_REASON);
    expect(reasonOrFallback("")).toBe(UNKNOWN_REASON);
  });

  it("given a rejection with the instant it returns, when mapped, then it is blocked; a code from the future falls back", () => {
    expect(rejectionOrFallback("blocked-until 2026-12-15T12:10:00.000Z")).toBe("blocked");
    expect(rejectionOrFallback("blocked")).toBe("blocked");
    expect(rejectionOrFallback("excluded-by-owner")).toBe("excluded-by-owner");
    expect(rejectionOrFallback("blocked-untilX")).toBe(UNKNOWN_REASON);
    expect(rejectionOrFallback("something-new")).toBe(UNKNOWN_REASON);
  });
});

describe("auto status contract", () => {
  it("given the status of the default mode, when parsed, then keeps the mode, the last decision, the week windows and the notice", () => {
    const status = autoStatusExtendedSchema.parse(statusDefault);

    expect(status.mode).toBe(AutoMode.Default);
    expect(status.lastDecision).toMatchObject({ action: "swap", reason: "exit-threshold", to: "work-b" });
    expect(status.weekExpiry).toEqual({ enabled: true, harvestWeekHours: 15, nearResetWeekHours: 15 });
    expect(status.priority).toBeNull();
    expect(status.notices?.map((notice) => notice.code)).toEqual([AutoNoticeCode.WeekWindowMigrated]);
  });

  it("given the status while a priority runs, when parsed, then the priority is the same object as priority status", () => {
    const status = autoStatusExtendedSchema.parse(statusPriority);

    expect(status.mode).toBe(AutoMode.Priority);
    expect(status.priority).toMatchObject({ accountId: "work-b", phase: PriorityPhase.Holding });
    expect(status.weekExpiry?.enabled).toBe(false);
  });

  it("given a status from a cca without the new fields, when parsed, then it is still valid and has none of them", () => {
    const status = autoStatusExtendedSchema.parse(statusRunning);

    expect(status.mode).toBeUndefined();
    expect(status.lastDecision).toBeUndefined();
    expect(status.notices).toBeUndefined();
  });

  it("given a status with a mode or a notice this app does not know, when parsed, then it is tolerated", () => {
    const future = {
      ...statusDefault,
      mode: "future-mode",
      notices: [{ code: "new", at: "2026-12-15T00:00:00Z" }],
    };

    expect(autoStatusExtendedSchema.safeParse(future).success).toBe(true);
  });

  it("given a status with a malformed week window, when parsed, then it is rejected", () => {
    const broken = { ...statusDefault, weekExpiry: { enabled: "yes", harvestWeekHours: 15 } };

    expect(autoStatusExtendedSchema.safeParse(broken).success).toBe(false);
  });
});

describe("simulation contract", () => {
  it("given a simulation that swaps, when parsed, then keeps the ranking in order, the rejections and the plan", () => {
    const report = simulationReportSchema.parse(simulateSwap);

    expect(report.decision).toMatchObject({
      action: "swap",
      reason: "exit-threshold",
      from: "work-a",
      to: "work-b",
    });
    expect(report.decision.ranking.map((entry) => [entry.accountId, entry.tier])).toEqual([
      ["work-b", "harvest"],
      ["work-c", "below-threshold"],
    ]);
    expect(report.decision.rejected).toHaveLength(3);
    expect(report.decision.plan).toMatchObject({ exitAtPercent: 85, nearReset: false });
    expect(report.with).toBeUndefined();
  });

  it("given a simulation that keeps to burn the expiring week, when parsed, then the target is empty", () => {
    const report = simulationReportSchema.parse(simulateKeep);

    expect(report.decision).toMatchObject({ action: "keep", reason: "burn-expiring", to: null });
    expect(report.decision.plan?.nearReset).toBe(true);
    expect(report.decision.ranking).toEqual([]);
  });

  it("given a simulation that waits, when parsed, then the comeback instant and account are kept", () => {
    const report = simulationReportSchema.parse(simulateWait);

    expect(report.decision).toMatchObject({ action: "wait", comebackAccountId: "work-b" });
    expect(report.decision.comebackAt).toBe("2026-12-15T17:10:00.000Z");
  });

  it("given a simulation with settings that are not saved, when parsed, then the echo of the values used is kept", () => {
    const report = simulationReportSchema.parse(simulateWith);

    expect(report.with).toEqual({ autoMode: "balance", harvestWeekHours: 20, weekExpiryEnabled: false });
  });

  it("given a simulation with a field this app does not know, when parsed, then it is tolerated", () => {
    const future = { ...simulateSwap, extra: 1, decision: { ...simulateSwap.decision, extra: [1] } };

    expect(simulationReportSchema.safeParse(future).success).toBe(true);
  });

  it("given a simulation without the decision or with a ranking of the wrong shape, when parsed, then it is rejected", () => {
    const { decision: _decision, ...noDecision } = simulateSwap;
    const badRanking = {
      ...simulateSwap,
      decision: { ...simulateSwap.decision, ranking: [{ accountId: "work-b" }] },
    };

    expect(simulationReportSchema.safeParse(noDecision).success).toBe(false);
    expect(simulationReportSchema.safeParse(badRanking).success).toBe(false);
  });
});

describe("priority contract", () => {
  it.each([
    ["holding", prioHolding, PriorityPhase.Holding],
    ["relaying", prioRelaying, PriorityPhase.Relaying],
    ["waiting", prioWaiting, PriorityPhase.Waiting],
  ])("given the %s fixture, when parsed, then the phase is kept", (_name, fixture, phase) => {
    const status = priorityStatusSchema.parse(fixture);

    expect(status.active).toBe(true);
    expect(status.priority?.phase).toBe(phase);
    expect(status.expiringElsewhere).toMatchObject({ accountId: "work-d", weekLeftPercent: 40 });
  });

  it("given a priority that passed the turn, when parsed, then it says to whom and when it comes back", () => {
    const status = priorityStatusSchema.parse(prioRelaying);

    expect(status.priority).toMatchObject({ relayingTo: "work-a", returnAt: "2026-12-15T16:30:00.000Z" });
  });

  it("given a priority that waits, when parsed, then the kind of the obstacle is kept", () => {
    const status = priorityStatusSchema.parse(prioWaiting);

    expect(status.priority?.waiting?.kind).toBe(PriorityWaitingKind.Folder);
  });

  it("given no priority, when parsed, then it is inactive and the last end is kept", () => {
    const status = priorityStatusSchema.parse(prioNone);

    expect(status).toMatchObject({ active: false, priority: null, lastEnd: { reason: "manual-swap" } });
    expect(status.expiringElsewhere).toBeNull();
  });

  it("given an end reason from the future, when read, then it is tolerated and maps to no known reason", () => {
    const future = {
      ...prioNone,
      lastEnd: { accountId: "work-b", at: "2026-12-15T13:00:00.000Z", reason: "new" },
    };

    expect(priorityStatusSchema.safeParse(future).success).toBe(true);
    expect(knownEndReason("new")).toBeNull();
    expect(knownEndReason("week-exhausted")).toBe("week-exhausted");
  });

  it("given an unknown phase, a missing account or another version, when parsed, then it is rejected", () => {
    const priority = prioHolding.priority;

    expect(
      priorityStatusSchema.safeParse({ ...prioHolding, priority: { ...priority, phase: "sleeping" } })
        .success,
    ).toBe(false);
    expect(
      priorityStatusSchema.safeParse({ ...prioHolding, priority: { ...priority, accountId: "" } }).success,
    ).toBe(false);
    expect(priorityStatusSchema.safeParse({ ...prioHolding, version: 2 }).success).toBe(false);
  });

  it("given a field this app does not know, when parsed, then it is tolerated", () => {
    expect(priorityStatusSchema.safeParse({ ...prioHolding, extra: true }).success).toBe(true);
  });
});

describe("duration of a priority (hh:mm)", () => {
  it.each([
    ["00:15", 15],
    ["00:16", 16],
    ["05:00", 300],
    ["5:30", 330],
    ["24:00", 1440],
    ["72:00", 4320],
  ])("given %s, when parsed, then it is %i minutes", (text, minutes) => {
    expect(parseHoursMinutes(text)).toEqual({ ok: true, minutes });
  });

  it.each([["00:00"], ["00:14"], ["00:01"]])("given %s, when parsed, then it is too short", (text) => {
    expect(parseHoursMinutes(text)).toEqual({ ok: false, problem: DurationProblem.TooShort });
  });

  it.each([["72:01"], ["73:00"], ["99:59"]])("given %s, when parsed, then it is too long", (text) => {
    expect(parseHoursMinutes(text)).toEqual({ ok: false, problem: DurationProblem.TooLong });
  });

  it.each([[""], ["5"], ["05:60"], ["05:5"], ["-1:00"], ["abc"], ["1:2:3"], ["100:00"], ["05.30"]])(
    "given %j, when parsed, then it is not a duration",
    (text) => {
      expect(parseHoursMinutes(text)).toEqual({ ok: false, problem: DurationProblem.Invalid });
    },
  );

  it("given minutes, when formatted, then it is hh:mm with two digits and parses back", () => {
    expect(formatHoursMinutes(300)).toBe("05:00");
    expect(formatHoursMinutes(15)).toBe("00:15");
    expect(formatHoursMinutes(4320)).toBe("72:00");
    expect(formatHoursMinutes(-5)).toBe("00:00");
    expect(parseHoursMinutes(formatHoursMinutes(135))).toEqual({ ok: true, minutes: 135 });
  });
});

describe("settings contract with the new keys", () => {
  it("given the schema with the week windows, when parsed, then max null reads as no maximum and the step is kept", () => {
    const schema = settingsSchemaReportSchema.parse(settingsSchemaModes);
    const harvest = schema.settings.find((spec) => spec.key === SettingKey.HarvestWeekHours);

    expect(harvest).toMatchObject({ default: 15, min: 5, step: 5 });
    expect(harvest?.max).toBeUndefined();
    expect(schema.settings.find((spec) => spec.key === SettingKey.NearResetWeekHours)?.step).toBe(5);
  });

  it("given the schema, when parsed, then every new key is there with its kind and default", () => {
    const schema = settingsSchemaReportSchema.parse(settingsSchemaModes);
    const byKey = new Map(schema.settings.map((spec) => [spec.key, spec]));

    expect(byKey.get(SettingKey.WeekExpiryEnabled)).toMatchObject({ kind: "boolean", default: true });
    expect(byKey.get(SettingKey.AutoMode)).toMatchObject({
      kind: "enum",
      default: "default",
      values: ["default", "balance"],
    });
    expect(byKey.get(SettingKey.NotifyOnly)).toMatchObject({ kind: "boolean", default: false });
    expect(byKey.get(SettingKey.RespectManualMinutes)).toMatchObject({ kind: "integer", default: 0 });
    expect(byKey.get(SettingKey.BalanceSpreadPoints)?.default).toBe(25);
    expect(byKey.get(SettingKey.BalanceFloorPercent)?.default).toBe(15);
    expect(byKey.get(SettingKey.BalanceWeekWeight)?.default).toBe(1.5);
    expect(byKey.get(SettingKey.MinRunwayMinutes)?.default).toBe(15);
  });

  it("given the values, when parsed, then the effective value forced by the environment is kept", () => {
    const values = settingsValuesReportSchema.parse(settingsGetModes);
    const byKey = new Map(values.settings.map((entry) => [entry.key, entry]));

    expect(byKey.get(SettingKey.AutoMode)).toMatchObject({ value: "default", effective: "balance" });
    expect(byKey.get(SettingKey.HarvestWeekHours)).toMatchObject({ value: 20, isDefault: false });
  });

  it("given a spec with a wrong step, when parsed, then it is rejected", () => {
    const bad = { ...settingsSchemaModes, settings: [{ ...settingsSchemaModes.settings[0], step: "five" }] };

    expect(settingsSchemaReportSchema.safeParse(bad).success).toBe(false);
  });
});

describe("swap log with the reason code", () => {
  it("given entries with and without reasonCode, when parsed, then both are valid and the code is kept", () => {
    const entries = swapLogSchema.parse(swapLogReasons);

    expect(entries.map((entry) => entry.reasonCode)).toEqual([
      "exit-threshold",
      "harvest-expiring",
      undefined,
    ]);
    expect(swapLogSchema.safeParse(swapLog).success).toBe(true);
  });
});
