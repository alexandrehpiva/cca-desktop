import { describe, expect, it } from "vitest";
import uiPriorityStart from "../contracts/fixtures/app-ui-priority-start.v1.json" with { type: "json" };
import decisions from "../contracts/fixtures/auto-decisions.v1.json" with { type: "json" };
import simulateWith from "../contracts/fixtures/auto-simulate-with.v1.json" with { type: "json" };
import statusDefault from "../contracts/fixtures/auto-status-default-mode.v1.json" with { type: "json" };
import prioHolding from "../contracts/fixtures/priority-status-holding.v1.json" with { type: "json" };
import prioNone from "../contracts/fixtures/priority-status-none.v1.json" with { type: "json" };
import {
  type AccountOperation,
  ConfirmAction,
  type SessionEvent,
  sessionEventSchema,
} from "../src/contracts/accounts";
import { CcaErrorCode } from "../src/contracts/errors";
import { requiredFeatures } from "../src/features/accounts/model";
import { createAccountGateway, type EventChannel } from "../src/platform/accounts";
import { createAutoSwapPort, createPriorityPort } from "../src/platform/autoswap";
import { CcaFeature, offers } from "../src/platform/cca";

type Call = { command: string; args: Record<string, unknown> | undefined };

function native(answer: (command: string) => unknown) {
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    const value = answer(command);
    if (value instanceof Error) throw value.cause;
    return value;
  };
  return { invoke, calls };
}

const rejects = (payload: unknown) => new Error("rejected", { cause: payload });
const unsupported = {
  code: "cca-version-unsupported",
  detail: "missing feature: auto-explain",
  ccaCode: null,
};

describe("auto swap port", () => {
  it("given the native layer answers with the decisions fixture, when read, then the validated report comes back", async () => {
    const { invoke, calls } = native(() => decisions);

    const result = await createAutoSwapPort(invoke).readDecisions(30);

    expect(calls).toEqual([{ command: "cca_auto_decisions", args: { limit: 30 } }]);
    expect(result.ok && result.value.decisions[0]?.reason).toBe("exit-threshold");
  });

  it.each([[0], [201], [-1], [2.5], [Number.NaN]])(
    "given the limit %s, when decisions are read, then it is refused before calling the native layer",
    async (limit) => {
      const { invoke, calls } = native(() => decisions);

      const result = await createAutoSwapPort(invoke).readDecisions(limit);

      expect(result).toEqual({
        ok: false,
        error: { code: CcaErrorCode.CommandFailed, detail: null, ccaCode: "invalid-input" },
      });
      expect(calls).toEqual([]);
    },
  );

  it("given a cca without the feature, when decisions are read, then the unsupported error reaches the screen", async () => {
    const { invoke } = native(() => rejects(unsupported));

    const result = await createAutoSwapPort(invoke).readDecisions(20);

    expect(result).toEqual({ ok: false, error: unsupported });
  });

  it("given an answer that breaks the contract, when decisions are read, then it is bad-output", async () => {
    const { invoke } = native(() => ({ version: 1, decisions: [{ action: "keep" }] }));

    const result = await createAutoSwapPort(invoke).readDecisions(20);

    expect(result).toEqual({
      ok: false,
      error: { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null },
    });
  });

  it("given the auto status with the new fields, when read, then the mode and the last decision are validated", async () => {
    const { invoke, calls } = native(() => statusDefault);

    const result = await createAutoSwapPort(invoke).readStatus();

    expect(calls).toEqual([{ command: "cca_read", args: { reading: "auto-status" } }]);
    expect(result.ok && result.value.mode).toBe("default");
  });

  it("given settings that are not saved, when the simulation is read, then they travel as with and the echo comes back", async () => {
    const { invoke, calls } = native(() => simulateWith);

    const result = await createAutoSwapPort(invoke).readSimulation({
      with: { autoMode: "balance", harvestWeekHours: 20, weekExpiryEnabled: false },
    });

    expect(calls).toEqual([
      {
        command: "cca_auto_simulate",
        args: { with: { autoMode: "balance", harvestWeekHours: 20, weekExpiryEnabled: false } },
      },
    ]);
    expect(result.ok && result.value.with).toEqual({
      autoMode: "balance",
      harvestWeekHours: 20,
      weekExpiryEnabled: false,
    });
  });

  it("given no settings, when the simulation is read, then the plain command is asked", async () => {
    const { invoke, calls } = native(() => simulateWith);

    await createAutoSwapPort(invoke).readSimulation();

    expect(calls).toEqual([{ command: "cca_auto_simulate", args: { with: null } }]);
  });

  it("given a cca that refuses the settings, when the simulation is read, then the refusal code reaches the screen", async () => {
    const refusal = { code: "command-failed", detail: null, ccaCode: "invalid-value" };
    const { invoke } = native(() => rejects(refusal));

    const result = await createAutoSwapPort(invoke).readSimulation({ with: { harvestWeekHours: 13 } });

    expect(result).toEqual({ ok: false, error: refusal });
  });
});

describe("priority port", () => {
  it("given a priority running, when read, then the validated status comes back", async () => {
    const { invoke, calls } = native(() => prioHolding);

    const result = await createPriorityPort(invoke).readStatus();

    expect(calls).toEqual([{ command: "cca_read", args: { reading: "priority-status" } }]);
    expect(result.ok && result.value.priority?.phase).toBe("holding");
  });

  it("given no priority, when read, then the status is inactive", async () => {
    const { invoke } = native(() => prioNone);

    const result = await createPriorityPort(invoke).readStatus();

    expect(result.ok && result.value.active).toBe(false);
  });

  it("given a cca without the priority feature, when read, then it is the unsupported error", async () => {
    const { invoke } = native(() => rejects({ ...unsupported, detail: "missing feature: priority" }));

    const result = await createPriorityPort(invoke).readStatus();

    expect(!result.ok && result.error.code).toBe(CcaErrorCode.Unsupported);
  });

  it("given an answer that breaks the contract, when read, then it is bad-output", async () => {
    const { invoke } = native(() => ({
      ...prioHolding,
      priority: { ...prioHolding.priority, phase: "sleeping" },
    }));

    const result = await createPriorityPort(invoke).readStatus();

    expect(!result.ok && result.error.code).toBe(CcaErrorCode.BadOutput);
  });
});

describe("capability detection", () => {
  const current = (features: string[]) => ({ kind: "current" as const, ccaVersion: "0.7.0", features });

  it("given the capabilities of a cca with the new functions, when asked, then each is offered", () => {
    const all = current(["auto-explain", "week-expiry", "auto-modes", "priority"]);

    expect(offers(all, CcaFeature.AutoExplain)).toBe(true);
    expect(offers(all, CcaFeature.WeekExpiry)).toBe(true);
    expect(offers(all, CcaFeature.AutoModes)).toBe(true);
    expect(offers(all, CcaFeature.Priority)).toBe(true);
  });

  it("given a cca that predates them, when asked, then none is offered, and a legacy cca offers nothing", () => {
    const old = current(["settings-json", "scheduler-json"]);

    for (const feature of [
      CcaFeature.AutoExplain,
      CcaFeature.WeekExpiry,
      CcaFeature.AutoModes,
      CcaFeature.Priority,
    ]) {
      expect(offers(old, feature)).toBe(false);
      expect(offers({ kind: "legacy" }, feature)).toBe(false);
    }
  });
});

describe("priority operations", () => {
  it("given the events the native side sends for a priority start, when parsed, then the confirmation names the start action", () => {
    const events = uiPriorityStart.map((event) => sessionEventSchema.parse(event));

    expect(events[0]).toMatchObject({ kind: "confirm-required", action: ConfirmAction.PriorityStart });
    expect(events.map((event) => event.kind)).toEqual(["confirm-required", "confirmed"]);
  });

  it("given a priority start, when run, then the operation goes to the native conversation and the confirmation comes back as an event", async () => {
    const seen: SessionEvent[] = [];
    let channel: EventChannel = { onmessage: () => {} };
    const calls: Call[] = [];
    const gateway = createAccountGateway(
      async (command, args) => {
        calls.push({ command, args });
        channel.onmessage(uiPriorityStart[0]);
        return { status: "cancelled" };
      },
      () => {
        channel = { onmessage: () => {} };
        return channel;
      },
    );
    const operation: AccountOperation = {
      kind: "priority-start",
      id: "work-b",
      minutes: 300,
      stopAtPercent: null,
    };

    const end = await gateway.run(operation, (event) => seen.push(event));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe("account_session_start");
    expect(calls[0]?.args?.operation).toEqual(operation);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ kind: "confirm-required", action: "priority-start" });
    expect(end).toEqual({ ok: true, value: { status: "cancelled" } });
  });

  it("given a cca without the priority feature, when a priority starts, then the native layer answers unsupported", async () => {
    const gateway = createAccountGateway(
      async () => {
        throw unsupported;
      },
      () => ({ onmessage: () => {} }),
    );

    const end = await gateway.run(
      { kind: "priority-start", id: "work-b", minutes: 60, stopAtPercent: 90 },
      () => {},
    );

    expect(end).toEqual({ ok: false, error: unsupported });
  });

  it("given each priority operation, when asked what the cca must offer, then only the start needs the button", () => {
    expect(
      requiredFeatures({ kind: "priority-start", id: "work-b", minutes: 60, stopAtPercent: null }),
    ).toEqual([CcaFeature.Priority, CcaFeature.AppConfirm]);
    expect(requiredFeatures({ kind: "priority-stop" })).toEqual([CcaFeature.Priority]);
    expect(requiredFeatures({ kind: "priority-extend", minutes: 30 })).toEqual([CcaFeature.Priority]);
  });
});
