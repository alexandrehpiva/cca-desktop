/**
 * Só no desenvolvimento: serve, com as fixtures do contrato, tudo o que as telas da troca automática explicada e da
 * prioridade pedem ao nativo, para ver cada estado no navegador e nas capturas de tela. Pelo endereço:
 * `?demo=autoswap&state=<estado>` (ou `?autoswap=<estado>` junto de outros parâmetros do harness).
 *
 * Estados: `default` (troca com ranking, modo padrão), `keep` (gasta a semana que expira), `wait` (espera a conta
 * voltar), `balance` (modo Balancear), `holding`, `relaying` e `waiting` (prioridade em andamento, em cada fase),
 * `empty` (sem decisões), `old` (cca sem as funções novas: o `capabilities` não as lista e as leituras novas
 * dizem "versão não suportada"), `legacy` (cca que nem conhece o `capabilities`) e `error` (as leituras falham).
 *
 * As contas são as do harness (`conta-a`...): as fixtures usam `work-a`... e os nomes são trocados na saída.
 * Iniciar, estender e encerrar uma prioridade passam pela confirmação de verdade da tela (pedido `priority-start`,
 * decisão por `account_session_decide`) e mudam o estado servido. Nunca entra no app instalado e nunca fala com o cca.
 */
import decisions from "../../contracts/fixtures/auto-decisions.v1.json" with { type: "json" };
import decisionsEmpty from "../../contracts/fixtures/auto-decisions-empty.v1.json" with { type: "json" };
import simulateKeep from "../../contracts/fixtures/auto-simulate-keep-burn-expiring.v1.json" with {
  type: "json",
};
import simulateSwap from "../../contracts/fixtures/auto-simulate-swap.v1.json" with { type: "json" };
import simulateWait from "../../contracts/fixtures/auto-simulate-wait.v1.json" with { type: "json" };
import simulateWith from "../../contracts/fixtures/auto-simulate-with.v1.json" with { type: "json" };
import statusDefault from "../../contracts/fixtures/auto-status-default-mode.v1.json" with { type: "json" };
import statusDefaultOn from "../../contracts/fixtures/auto-status-default-on.v1.json" with { type: "json" };
import statusPriority from "../../contracts/fixtures/auto-status-priority-mode.v1.json" with { type: "json" };
import statusOld from "../../contracts/fixtures/auto-status-running.v1.json" with { type: "json" };
import guardFree from "../../contracts/fixtures/guard-status-free.v1.json" with { type: "json" };
import priorityHolding from "../../contracts/fixtures/priority-status-holding.v1.json" with { type: "json" };
import priorityNone from "../../contracts/fixtures/priority-status-none.v1.json" with { type: "json" };
import priorityRelaying from "../../contracts/fixtures/priority-status-relaying.v1.json" with {
  type: "json",
};
import priorityWaiting from "../../contracts/fixtures/priority-status-waiting.v1.json" with { type: "json" };
import {
  AUTO_EXPLAIN_FEATURE,
  AUTO_MODES_FEATURE,
  PRIORITY_FEATURE,
  WEEK_EXPIRY_FEATURE,
} from "../contracts/health";
import { formatHoursMinutes } from "../contracts/priority";

export const AutoSwapState = {
  Default: "default",
  Keep: "keep",
  Wait: "wait",
  Balance: "balance",
  /** Sem arquivo de configuração: a troca automática vem ligada e o cca avisa isso. */
  DefaultOn: "default-on",
  Holding: "holding",
  Relaying: "relaying",
  Waiting: "waiting",
  Empty: "empty",
  Old: "old",
  Legacy: "legacy",
  Error: "error",
} as const;
export type AutoSwapState = (typeof AutoSwapState)[keyof typeof AutoSwapState];

export const NEW_AUTO_FEATURES = [
  AUTO_EXPLAIN_FEATURE,
  WEEK_EXPIRY_FEATURE,
  AUTO_MODES_FEATURE,
  PRIORITY_FEATURE,
];

const CONFIRM_TIMEOUT_SECONDS = 120;
const REQUEST_BASE = 1000;
const OPERATION_DELAY_MS = 300;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const MAX_PRIORITY_MS = 72 * 60 * MS_PER_MINUTE;

/** As contas das fixtures do cca e as do harness da tela Contas (`statusSample`). */
const HARNESS_NAMES: ReadonlyArray<readonly [string, string]> = [
  ["work-a", "conta-a"],
  ["work-b", "conta-b"],
  ["work-c", "conta-c"],
  ["work-d", "conta-d"],
  ['"personal"', '"conta-e"'],
  ["Work A", "Conta A"],
  ["Work B", "Conta B"],
  ["Work C", "Conta C"],
  ["Work D", "Conta D"],
];

function forHarness<T>(fixture: T): T {
  let text = JSON.stringify(fixture);
  for (const [from, to] of HARNESS_NAMES) text = text.replaceAll(from, to);
  return JSON.parse(text) as T;
}

const refused = (ccaCode: string) => ({ code: "command-failed", detail: null, ccaCode });
const unsupported = (feature: string) => ({
  code: "cca-version-unsupported",
  detail: `missing feature: ${feature}`,
  ccaCode: null,
});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface PriorityFixture {
  readonly version: number;
  readonly active: boolean;
  readonly priority: Record<string, unknown> | null;
  readonly lastEnd?: unknown;
  readonly expiringElsewhere?: unknown;
}

interface DemoOperation {
  readonly kind: string;
  readonly id?: string;
  readonly minutes?: number;
  readonly stopAtPercent?: number | null;
}

interface DemoChannel {
  onmessage: (message: unknown) => void;
}

export function resolveAutoSwapState(search: string): AutoSwapState | null {
  const params = new URLSearchParams(search);
  const state =
    params.get("demo") === "autoswap" ? (params.get("state") ?? "default") : params.get("autoswap");
  if (state === null) return null;
  return (Object.values(AutoSwapState) as string[]).includes(state)
    ? (state as AutoSwapState)
    : AutoSwapState.Default;
}

export function createAutoSwapDemo(state: AutoSwapState, now: () => Date = () => new Date()) {
  const lacksNewFeatures = state === AutoSwapState.Old || state === AutoSwapState.Legacy;
  const initialPriority = (): PriorityFixture => {
    switch (state) {
      case AutoSwapState.Holding:
        return forHarness(priorityHolding);
      case AutoSwapState.Relaying:
        return forHarness(priorityRelaying);
      case AutoSwapState.Waiting:
        return forHarness(priorityWaiting);
      default:
        return forHarness(priorityNone);
    }
  };
  let priority = initialPriority();
  // A prioridade do estado servido conta a partir de agora: o tempo que resta continua a descer na tela.
  let priorityEndsAt: number | null =
    priority.priority === null
      ? null
      : now().getTime() + Number(priority.priority.remainingSeconds) * MS_PER_SECOND;
  const waiting = new Map<number, (approve: boolean) => void>();
  let requestSeq = REQUEST_BASE;

  const priorityNow = (): PriorityFixture => {
    if (priority.priority === null || priorityEndsAt === null) return priority;
    const remaining = Math.max(0, Math.round((priorityEndsAt - now().getTime()) / MS_PER_SECOND));
    return {
      ...priority,
      priority: {
        ...priority.priority,
        until: new Date(priorityEndsAt).toISOString(),
        remainingSeconds: remaining,
      },
    };
  };

  const labelOf = (id: string) => `Conta ${id.slice(-1).toUpperCase()}`;

  function autoStatus() {
    if (lacksNewFeatures) return statusOld;
    if (priority.priority !== null)
      return { ...forHarness(statusPriority), priority: priorityNow().priority };
    if (state === AutoSwapState.DefaultOn) return forHarness(statusDefaultOn);
    const base = forHarness(statusDefault);
    return state === AutoSwapState.Balance ? { ...base, mode: "balance" } : base;
  }

  function simulation(overrides: Record<string, unknown> | null) {
    const base =
      state === AutoSwapState.Keep || priority.priority !== null
        ? simulateKeep
        : state === AutoSwapState.Wait
          ? simulateWait
          : state === AutoSwapState.Balance || overrides?.autoMode === "balance"
            ? simulateWith
            : simulateSwap;
    const { with: _echo, ...report } = forHarness(base) as Record<string, unknown>;
    return overrides === null ? report : { ...report, with: overrides };
  }

  function checkOverrides(overrides: Record<string, unknown>) {
    for (const key of ["harvestWeekHours", "nearResetWeekHours"]) {
      const value = overrides[key];
      if (value === undefined) continue;
      if (typeof value !== "number" || value < 5 || value % 5 !== 0) throw refused("invalid-value");
    }
  }

  async function runPriority(operation: DemoOperation, channel: DemoChannel) {
    if (lacksNewFeatures) throw unsupported(PRIORITY_FEATURE);
    await sleep(OPERATION_DELAY_MS);
    const at = now();
    if (operation.kind === "priority-start") {
      const minutes = Number(operation.minutes);
      const id = String(operation.id);
      requestSeq += 1;
      const requestId = requestSeq;
      const answer = new Promise<boolean>((resolve) => waiting.set(requestId, resolve));
      const replaced =
        priority.priority === null
          ? ""
          : ` This replaces the priority of ${String(priority.priority.label)}.`;
      channel.onmessage({
        kind: "confirm-required",
        requestId,
        method: "button",
        action: "priority-start",
        summary: `Keep the account ${labelOf(id)} in the slot for ${formatHoursMinutes(minutes)}.${replaced}`,
        timeoutSeconds: CONFIRM_TIMEOUT_SECONDS,
      });
      if (!(await answer)) return { status: "cancelled" };
      channel.onmessage({ kind: "confirmed" });
      const template = forHarness(priorityHolding).priority as Record<string, unknown>;
      priorityEndsAt = at.getTime() + minutes * MS_PER_MINUTE;
      priority = {
        ...priority,
        active: true,
        priority: {
          ...template,
          accountId: id,
          label: labelOf(id),
          startedAt: at.toISOString(),
          phaseSince: at.toISOString(),
          stopAtPercent: operation.stopAtPercent ?? 100,
          phase: "holding",
          waiting: null,
          relayingTo: null,
          returnAt: null,
        },
      };
      return { status: "completed", result: priorityNow() };
    }
    if (priority.priority === null)
      return { status: "failed", ccaCode: "no-priority", reason: null, message: null };
    if (operation.kind === "priority-stop") {
      const ended = String(priority.priority.accountId);
      priority = {
        ...forHarness(priorityNone),
        lastEnd: { accountId: ended, at: at.toISOString(), reason: "cancelled" },
      };
      priorityEndsAt = null;
      return { status: "completed", result: priority };
    }
    const next = (priorityEndsAt ?? at.getTime()) + Number(operation.minutes) * MS_PER_MINUTE;
    if (next - at.getTime() > MAX_PRIORITY_MS)
      return { status: "failed", ccaCode: "invalid-value", reason: null, message: null };
    priorityEndsAt = next;
    return { status: "completed", result: priorityNow() };
  }

  return {
    state,
    /** Os nomes que o `capabilities` lista neste estado (sem os novos em `old`). */
    features(base: readonly string[]): readonly string[] {
      return lacksNewFeatures
        ? base.filter((feature) => !NEW_AUTO_FEATURES.includes(feature))
        : [...base, ...NEW_AUTO_FEATURES];
    },
    /** Responde aos comandos da troca automática explicada e da prioridade; `undefined` para os que não são daqui. */
    async handle(command: string, args: Record<string, unknown> | undefined): Promise<unknown> {
      switch (command) {
        case "cca_probe":
          return state === AutoSwapState.Legacy ? { kind: "legacy" } : undefined;
        case "cca_read": {
          if (args?.reading === "auto-status") {
            if (state === AutoSwapState.Error) throw { code: "timed-out", detail: null, ccaCode: null };
            return autoStatus();
          }
          // O painel e a prioridade leem o ajuste `autoSwap` (ligado neste harness) e o vigia.
          if (args?.reading === "settings-get") {
            return {
              version: 1,
              settings: [{ key: "autoSwap", value: true, default: false, isDefault: false }],
            };
          }
          if (args?.reading === "guard-status") return guardFree;
          if (args?.reading === "priority-status") {
            if (state === AutoSwapState.Error) throw { code: "timed-out", detail: null, ccaCode: null };
            if (lacksNewFeatures) throw unsupported(PRIORITY_FEATURE);
            return priorityNow();
          }
          return undefined;
        }
        case "cca_auto_decisions": {
          if (state === AutoSwapState.Error) throw { code: "timed-out", detail: null, ccaCode: null };
          if (lacksNewFeatures) throw unsupported(AUTO_EXPLAIN_FEATURE);
          const limit = Number(args?.limit);
          if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw refused("invalid-input");
          const report = state === AutoSwapState.Empty ? decisionsEmpty : forHarness(decisions);
          return { ...report, decisions: report.decisions.slice(0, limit) };
        }
        case "cca_auto_simulate": {
          if (state === AutoSwapState.Error) throw { code: "timed-out", detail: null, ccaCode: null };
          const overrides = (args?.with ?? null) as Record<string, unknown> | null;
          if (overrides !== null && Object.keys(overrides).length > 0 && lacksNewFeatures) {
            throw unsupported(AUTO_EXPLAIN_FEATURE);
          }
          if (overrides !== null) checkOverrides(overrides);
          return simulation(overrides !== null && Object.keys(overrides).length > 0 ? overrides : null);
        }
        case "account_session_start": {
          const operation = args?.operation as DemoOperation | undefined;
          if (operation === undefined || !operation.kind.startsWith("priority-")) return undefined;
          return runPriority(operation, args?.onEvent as DemoChannel);
        }
        case "account_session_decide": {
          const resolve = waiting.get(Number(args?.requestId));
          if (resolve === undefined) return undefined;
          waiting.delete(Number(args?.requestId));
          resolve(args?.approve === true);
          return true;
        }
        default:
          return undefined;
      }
    },
  };
}
