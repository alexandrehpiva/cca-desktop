import { describe, expect, it } from "vitest";
import type { SessionEvent } from "../src/contracts/accounts";
import { CcaErrorCode } from "../src/contracts/errors";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { createAccountGateway } from "../src/platform/accounts";
import { createAutoSwapPort, createPriorityPort } from "../src/platform/autoswap";
import { CcaFeature, createCcaGateway, offers } from "../src/platform/cca";

const demo = (state: string) => createFixtureInvoke(`?demo=autoswap&state=${state}`);

describe("dev harness for the auto swap states", () => {
  it("given the default state, when the decisions are read through the real port, then the fixture is served and parses", async () => {
    const result = await createAutoSwapPort(demo("default")).readDecisions(5);

    expect(result.ok && result.value.decisions).toHaveLength(5);
    expect(result.ok && result.value.decisions[0]?.from).toBe("conta-a");
  });

  it.each([
    ["default", "swap", "exit-threshold"],
    ["keep", "keep", "burn-expiring"],
    ["wait", "wait", "exit-blocked"],
    ["balance", "swap", "balance-spread"],
  ])(
    "given the %s state, when the simulation is read, then it is a %s for %s",
    async (state, action, reason) => {
      const result = await createAutoSwapPort(demo(state)).readSimulation();

      expect(result.ok && result.value.decision).toMatchObject({ action, reason });
      expect(result.ok && result.value.with).toBeUndefined();
    },
  );

  it("given settings that are not saved, when the simulation is read, then the echo is served and a bad week window is refused", async () => {
    const port = createAutoSwapPort(demo("default"));

    const accepted = await port.readSimulation({ with: { harvestWeekHours: 20 } });
    const refused = await port.readSimulation({ with: { harvestWeekHours: 13 } });
    const balanced = await port.readSimulation({ with: { autoMode: "balance" } });

    expect(accepted.ok && accepted.value.with).toEqual({ harvestWeekHours: 20 });
    expect(!refused.ok && refused.error.ccaCode).toBe("invalid-value");
    expect(balanced.ok && balanced.value.decision.reason).toBe("balance-spread");
  });

  it.each([
    ["default", "default", false],
    ["balance", "balance", false],
    ["holding", "priority", true],
    ["relaying", "priority", true],
    ["waiting", "priority", true],
  ])(
    "given the %s state, when the auto status is read, then the mode is %s",
    async (state, mode, hasPriority) => {
      const result = await createAutoSwapPort(demo(state)).readStatus();

      expect(result.ok && result.value.mode).toBe(mode);
      expect(result.ok && result.value.priority !== null).toBe(hasPriority);
    },
  );

  it.each([
    ["holding", "holding"],
    ["relaying", "relaying"],
    ["waiting", "waiting"],
  ])(
    "given the %s state, when the priority is read, then the phase is %s and the account is the harness one",
    async (state, phase) => {
      const result = await createPriorityPort(demo(state)).readStatus();

      expect(result.ok && result.value.priority?.phase).toBe(phase);
      expect(result.ok && result.value.priority?.accountId).toBe("conta-b");
      expect(result.ok && result.value.priority?.label).toBe("Conta B");
    },
  );

  it("given the default state, when the priority is read, then there is none", async () => {
    const result = await createPriorityPort(demo("default")).readStatus();

    expect(result.ok && result.value).toMatchObject({ active: false, priority: null });
  });

  it("given no decisions yet, when read, then the list is empty", async () => {
    const result = await createAutoSwapPort(demo("empty")).readDecisions(20);

    expect(result.ok && result.value.decisions).toEqual([]);
  });

  it("given a cca that predates the functions, when asked, then the probe omits them and the new reads are unsupported", async () => {
    const invoke = demo("old");
    const probe = await createCcaGateway(invoke).probeCompatibility();

    expect(probe.ok && offers(probe.value, CcaFeature.AutoExplain)).toBe(false);
    expect(probe.ok && offers(probe.value, CcaFeature.Priority)).toBe(false);
    expect(probe.ok && offers(probe.value, CcaFeature.AppConfirm)).toBe(true);
    const decisions = await createAutoSwapPort(invoke).readDecisions(20);
    const priority = await createPriorityPort(invoke).readStatus();
    const status = await createAutoSwapPort(invoke).readStatus();
    expect(!decisions.ok && decisions.error.code).toBe(CcaErrorCode.Unsupported);
    expect(!priority.ok && priority.error.code).toBe(CcaErrorCode.Unsupported);
    expect(status.ok && status.value.mode).toBeUndefined();
  });

  it("given the state with the new functions, when probed, then all four are offered", async () => {
    const probe = await createCcaGateway(demo("default")).probeCompatibility();

    for (const feature of [
      CcaFeature.AutoExplain,
      CcaFeature.WeekExpiry,
      CcaFeature.AutoModes,
      CcaFeature.Priority,
    ]) {
      expect(probe.ok && offers(probe.value, feature)).toBe(true);
    }
  });

  it("given a legacy cca, when probed, then it offers nothing", async () => {
    const probe = await createCcaGateway(demo("legacy")).probeCompatibility();

    expect(probe).toEqual({ ok: true, value: { kind: "legacy" } });
  });

  it("given the error state, when anything is read, then it is a timeout", async () => {
    const invoke = demo("error");

    const results = [
      await createAutoSwapPort(invoke).readDecisions(20),
      await createAutoSwapPort(invoke).readSimulation(),
      await createAutoSwapPort(invoke).readStatus(),
      await createPriorityPort(invoke).readStatus(),
    ];

    for (const result of results) expect(!result.ok && result.error.code).toBe(CcaErrorCode.TimedOut);
  });

  it("given a state in a query next to other parameters, when the harness starts, then it serves the same fixtures", async () => {
    const result = await createPriorityPort(
      createFixtureInvoke("?fixture=states&autoswap=holding"),
    ).readStatus();

    expect(result.ok && result.value.active).toBe(true);
  });

  it("given no demo in the address, when the new reads are asked, then the harness does not know them", async () => {
    const invoke = createFixtureInvoke("?fixture=states");

    await expect(invoke("cca_auto_decisions", { limit: 5 })).rejects.toThrow("unknown command");
  });
});

describe("dev harness for the priority operations", () => {
  const open = (state: string) => {
    const invoke = demo(state);
    const events: SessionEvent[] = [];
    const gateway = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
    // O canal do navegador é um objeto simples que o lado de exemplo preenche: aqui o leitor é o gateway.
    const run = (operation: Parameters<typeof gateway.run>[0]) =>
      gateway.run(operation, (event) => {
        events.push(event);
        if (event.kind === "confirm-required") void gateway.decide(event.requestId, decision, event.method);
      });
    let decision = true;
    return {
      invoke,
      events,
      run,
      decide: (approve: boolean) => {
        decision = approve;
      },
    };
  };

  it("given a priority start, when approved, then the confirmation names the start action and the priority holds the account", async () => {
    const { invoke, events, run } = open("default");

    const end = await run({ kind: "priority-start", id: "conta-c", minutes: 300, stopAtPercent: null });

    expect(events.map((event) => event.kind)).toEqual(["confirm-required", "confirmed"]);
    expect(events[0]).toMatchObject({ action: "priority-start", method: "button" });
    expect(end.ok && end.value.status).toBe("completed");
    const status = await createPriorityPort(invoke).readStatus();
    expect(status.ok && status.value.priority).toMatchObject({
      accountId: "conta-c",
      phase: "holding",
      label: "Conta C",
    });
    expect(status.ok && status.value.priority?.remainingSeconds).toBeGreaterThan(299 * 60);
  });

  it("given a priority start, when denied, then it is cancelled and nothing changes", async () => {
    const { invoke, run, decide } = open("default");
    decide(false);

    const end = await run({ kind: "priority-start", id: "conta-c", minutes: 60, stopAtPercent: 90 });

    expect(end.ok && end.value.status).toBe("cancelled");
    const status = await createPriorityPort(invoke).readStatus();
    expect(status.ok && status.value.active).toBe(false);
  });

  it("given a running priority, when it is extended and then stopped, then the end moves and the last end is cancelled", async () => {
    const { invoke, events, run } = open("holding");
    const before = await createPriorityPort(invoke).readStatus();

    await run({ kind: "priority-extend", minutes: 60 });
    const extended = await createPriorityPort(invoke).readStatus();
    const stopped = await run({ kind: "priority-stop" });
    const after = await createPriorityPort(invoke).readStatus();

    expect(events).toEqual([]);
    expect(before.ok && extended.ok && Date.parse(extended.value.priority?.until ?? "")).toBeGreaterThan(
      Date.parse(before.ok ? (before.value.priority?.until ?? "") : ""),
    );
    expect(stopped.ok && stopped.value.status).toBe("completed");
    expect(after.ok && after.value).toMatchObject({
      active: false,
      lastEnd: { reason: "cancelled", accountId: "conta-b" },
    });
  });

  it("given a cca without the priority feature, when a priority starts, then it is unsupported", async () => {
    const { run } = open("old");

    const end = await run({ kind: "priority-start", id: "conta-c", minutes: 60, stopAtPercent: null });

    expect(!end.ok && end.error.code).toBe(CcaErrorCode.Unsupported);
  });
});
