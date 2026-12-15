import { describe, expect, it } from "vitest";
import autoSilent from "../contracts/fixtures/auto-status-silent.v1.json" with { type: "json" };
import guardPaused from "../contracts/fixtures/guard-status-paused.v1.json" with { type: "json" };
import policyFixture from "../contracts/fixtures/policy-custom.v1.json" with { type: "json" };
import routerDown from "../contracts/fixtures/router-status-down.v1.json" with { type: "json" };
import valuesFixture from "../contracts/fixtures/settings-get.v1.json" with { type: "json" };
import schemaFixture from "../contracts/fixtures/settings-schema.v1.json" with { type: "json" };
import swapLog from "../contracts/fixtures/swap-log.v1.json" with { type: "json" };
import type { AccountOperation, SessionEnd, SessionEvent } from "../src/contracts/accounts";
import { ConfirmDecision } from "../src/contracts/confirmation";
import { CcaErrorCode } from "../src/contracts/errors";
import type { AccountGateway, Result } from "../src/contracts/gateway";
import { createInsightsPort } from "../src/platform/history";
import { createNotificationsPort } from "../src/platform/notifications";
import { createSettingsPort } from "../src/platform/settings";

type Call = { command: string; args: Record<string, unknown> | undefined };

function native(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    const answer = answers[command];
    if (typeof answer === "function") return (answer as (args?: Record<string, unknown>) => unknown)(args);
    if (answer instanceof Error) throw answer.cause;
    return answer;
  };
  return { invoke, calls };
}

/** A conversa de contas do nativo, combinada: devolve o que o roteiro manda e guarda o que a tela decidiu. */
function conversation(
  script: (
    operation: AccountOperation,
    emit: (event: SessionEvent) => void,
  ) => Promise<Result<SessionEnd>> | Result<SessionEnd>,
) {
  const operations: AccountOperation[] = [];
  const decisions: { requestId: number; approve: boolean; method: string }[] = [];
  const gateway = {
    run: async (operation: AccountOperation, onEvent: (event: SessionEvent) => void) => {
      operations.push(operation);
      return script(operation, onEvent);
    },
    decide: async (requestId: number, approve: boolean, method: string) => {
      decisions.push({ requestId, approve, method });
      return true;
    },
  } as unknown as AccountGateway;
  return { gateway, operations, decisions };
}

const completed = (result: Record<string, unknown>): Result<SessionEnd> => ({
  ok: true,
  value: { status: "completed", result },
});

const askToConfirm = (requestId: number, action: string): SessionEvent => ({
  kind: "confirm-required",
  requestId,
  method: "button",
  action,
  summary: "x",
  timeoutSeconds: 120,
});

describe("settings port", () => {
  it("given the schema and values fixtures, when read, then the settings come back validated", async () => {
    const { invoke, calls } = native({
      cca_read: (args?: Record<string, unknown>) =>
        args?.reading === "settings-schema" ? schemaFixture : valuesFixture,
    });
    const port = createSettingsPort(conversation(() => completed({})).gateway, invoke);

    const schema = await port.readSchema();
    const values = await port.readValues();

    expect(schema.ok && schema.value.some((spec) => spec.key === "autoSwap")).toBe(true);
    expect(values.ok && values.value.find((entry) => entry.key === "thresholdPercent")?.value).toBe(85);
    expect(calls.map((call) => call.args)).toEqual([
      { reading: "settings-schema" },
      { reading: "settings-get" },
    ]);
  });

  it("given the policy fixture, when read and saved, then the proposal flag is not sent back", async () => {
    const { invoke } = native({ cca_read: policyFixture });
    const { gateway, operations } = conversation(() => completed({ version: 1, ok: true, folderRules: 2 }));
    const port = createSettingsPort(gateway, invoke);

    const read = await port.readPolicy();
    const saved = read.ok ? await port.savePolicy({ ...read.value, isProposal: true }) : read;

    expect(saved.ok && saved.value.folderRules).toBe(2);
    expect(operations[0]?.kind).toBe("policy-set");
    expect((operations[0] as { policy: object }).policy).not.toHaveProperty("isProposal");
  });

  it("given cca asks to confirm a policy, when saving, then it is denied without asking the owner", async () => {
    const { invoke } = native({});
    const { gateway, decisions } = conversation((_, emit) => {
      emit(askToConfirm(3, "settings-grant"));
      return { ok: true, value: { status: "cancelled" } };
    });

    const saved = await createSettingsPort(gateway, invoke).savePolicy({
      ...policyFixture,
      isProposal: false,
    } as never);

    expect(decisions).toEqual([{ requestId: 3, approve: false, method: "button" }]);
    expect(saved.ok).toBe(false);
  });

  it("given cca asks to confirm, when the owner approves through the port, then the answer returns with the request number", async () => {
    const { invoke } = native({});
    const { gateway, operations, decisions } = conversation(async (_, emit) => {
      emit(askToConfirm(7, "auto-swap-enable"));
      await new Promise((resolve) => setTimeout(resolve, 5));
      return completed({ version: 1, key: "autoSwap", value: true, previous: false, changed: true });
    });
    const asked: string[] = [];

    const result = await createSettingsPort(gateway, invoke).setSetting("autoSwap", true, {
      confirm: async (request) => {
        asked.push(request.action);
        return ConfirmDecision.Approve;
      },
    });

    expect(result.ok && result.value.changed).toBe(true);
    expect(asked).toEqual(["auto-swap-enable"]);
    expect(decisions).toEqual([{ requestId: 7, approve: true, method: "button" }]);
    expect(operations).toEqual([{ kind: "settings-set", key: "autoSwap", value: "true" }]);
  });

  it("given the window throws instead of answering, when cca asks, then it counts as deny", async () => {
    const { invoke } = native({});
    const { gateway, decisions } = conversation(async (_, emit) => {
      emit(askToConfirm(1, "settings-grant"));
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { ok: true, value: { status: "cancelled" } };
    });

    await createSettingsPort(gateway, invoke).setSetting("wake.mode", "resume", {
      confirm: async () => {
        throw new Error("closed");
      },
    });

    expect(decisions).toEqual([{ requestId: 1, approve: false, method: "button" }]);
  });

  it("given the owner denies, when saved, then it is reported as not confirmed", async () => {
    const { invoke } = native({});
    const { gateway } = conversation(() => ({ ok: true, value: { status: "cancelled" } }));

    const result = await createSettingsPort(gateway, invoke).setSetting("wake.mode", "resume", {
      confirm: async () => ConfirmDecision.Deny,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: CcaErrorCode.CommandFailed, detail: null, ccaCode: "not-confirmed" },
    });
  });

  it("given the conversation ends before the owner answers, when saved, then the open question is aborted", async () => {
    const { invoke } = native({});
    const { gateway } = conversation(async (_, emit) => {
      emit(askToConfirm(2, "settings-grant"));
      return { ok: true, value: { status: "timed-out" } };
    });
    let aborted = false;

    const result = await createSettingsPort(gateway, invoke).setSetting("wake.mode", "resume", {
      confirm: (_request, signal) =>
        new Promise((resolve) =>
          signal.addEventListener("abort", () => {
            aborted = true;
            resolve(ConfirmDecision.Deny);
          }),
        ),
    });

    expect(aborted).toBe(true);
    expect(result.ok === false && result.error.code).toBe(CcaErrorCode.TimedOut);
  });

  it("given cca refuses a value, when saved, then the refusal code reaches the screen", async () => {
    const { invoke } = native({});
    const { gateway } = conversation(() => ({
      ok: true,
      value: { status: "failed", ccaCode: "invalid-value", reason: null, message: null },
    }));

    const result = await createSettingsPort(gateway, invoke).setSetting("thresholdPercent", 500, {
      confirm: async () => ConfirmDecision.Deny,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: CcaErrorCode.CommandFailed, detail: null, ccaCode: "invalid-value" },
    });
  });

  it("given an answer that breaks the contract, when read, then it is bad-output", async () => {
    const { invoke } = native({ cca_read: { version: 2, settings: [] } });

    const result = await createSettingsPort(conversation(() => completed({})).gateway, invoke).readSchema();

    expect(result.ok === false && result.error.code).toBe(CcaErrorCode.BadOutput);
  });
});

describe("insights and notifications ports", () => {
  it("given the history and health fixtures, when read, then each part is validated alone", async () => {
    const { invoke } = native({
      cca_read: (args?: Record<string, unknown>) => {
        if (args?.reading === "swap-log") return swapLog;
        if (args?.reading === "auto-status") return autoSilent;
        if (args?.reading === "guard-status") return guardPaused;
        throw { code: "timed-out", detail: null, ccaCode: null };
      },
    });
    const port = createInsightsPort(invoke);

    const log = await port.readSwapLog();
    const health = await port.readHealth();

    expect(log.ok && log.value).toHaveLength(10);
    expect(health.schedule.ok && health.schedule.value.silent).toBe(true);
    expect(health.guard.ok && health.guard.value.paused?.reason).toBe("mark-missing");
    expect(health.router.ok).toBe(false);
    void routerDown;
  });

  it("given the native view, when read and written, then the prefs and coverage are validated", async () => {
    const view = {
      prefs: { activeChanged: true, allBlocked: false, accountReturned: true },
      coveredByCca: ["active-changed"],
      permission: "prompt",
    };
    const { invoke, calls } = native({ notifications_state: view, notifications_set: view });
    const port = createNotificationsPort(invoke);

    const read = await port.read();
    await port.write(view.prefs);

    expect(read.ok && read.value.coveredByCca).toEqual(["active-changed"]);
    expect(calls[1]).toEqual({ command: "notifications_set", args: { prefs: view.prefs } });
  });
});
