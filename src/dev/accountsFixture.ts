/**
 * O lado nativo das contas de mentirinha, só para rodar a tela no navegador (pnpm dev) e nos testes da tela.
 * Repete, em TypeScript, os eventos e os erros do protocolo do app do cca (docs/contract-cca.md), na mesma ordem
 * dos fixtures de contracts/fixtures; o fluxo de verdade é provado pelos testes do núcleo nativo (cargo test).
 * Nunca entra no app instalado, nunca fala com o cca e só mexe em contas fictícias.
 *
 * Cenários pelo endereço: ?scenario=recent-write | no-room | same-account | login-failed | add-code | old-cca
 * e ?step=<ms> (duração de cada etapa).
 * ?excluded=<id>,<id> começa com essas contas fora das trocas automáticas (a marca do cartão e o interruptor de Gerenciar).
 */
import type { SessionEnd, SessionEvent } from "../contracts/accounts";
import { AccountState, type AccountStatus, type StatusReport } from "../contracts/status";

export const Scenario = {
  Ok: "ok",
  RecentWrite: "recent-write",
  NoRoom: "no-room",
  SameAccount: "same-account",
  LoginFailed: "login-failed",
  /** O cadastro espera o código de confirmação (não segue sozinho). */
  AddCode: "add-code",
  OldCca: "old-cca",
} as const;
export type Scenario = (typeof Scenario)[keyof typeof Scenario];

export interface FixtureWorld {
  report: StatusReport;
}

interface Channel {
  onmessage: (message: unknown) => void;
}

type Operation =
  | { kind: "swap"; id: string }
  | { kind: "undo" }
  | { kind: "add"; id: string; label: string | null; class: "work" | "personal" | null; replace: boolean }
  | { kind: "rename"; id: string; label: string }
  | { kind: "set-class"; id: string; class: "work" | "personal" }
  | { kind: "remove"; id: string }
  | { kind: "set-auto-swap"; id: string; enabled: boolean };

const CONFIRM_ACTION = {
  swap: "swap",
  undo: "undo",
  add: "account-add",
  remove: "account-remove",
} as const;

const SIGN_IN_URL = "https://login.example.com/oauth/authorize?state=fixture";

export const ALL_FEATURES = [
  "usage-tokens",
  "error-json",
  "swap-json",
  "app-confirm",
  "account-events",
  "account-manage",
  "settings-json",
  "scheduler-json",
];

export function createAccountsFixture(world: FixtureWorld, search: string) {
  const params = new URLSearchParams(search);
  const scenario = (params.get("scenario") ?? Scenario.Ok) as Scenario;
  const step = Number(params.get("step") ?? 700);
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  let requestSeq = 0;
  let current: {
    decide: (approve: boolean) => void;
    code: (value: string) => void;
    cancel: () => void;
    awaiting: "none" | "decision" | "code";
  } | null = null;
  let lastSwap: { from: string; to: string } | null = null;

  const setActive = (id: string) => {
    world.report = {
      ...world.report,
      accounts: world.report.accounts.map((account) => ({ ...account, inSlot: account.id === id })),
      slot: { activeAccountId: id, changedAt: new Date().toISOString() },
    };
  };
  const activeId = () => world.report.slot?.activeAccountId ?? null;
  const find = (id: string) => world.report.accounts.find((account) => account.id === id);
  const replaceAccount = (id: string, change: Partial<AccountStatus>) => {
    world.report = {
      ...world.report,
      accounts: world.report.accounts.map((account) =>
        account.id === id ? { ...account, ...change } : account,
      ),
    };
  };
  for (const id of (params.get("excluded") ?? "").split(",").filter((item) => item !== "")) {
    if (find(id) !== undefined) replaceAccount(id, { excludedFromAuto: true });
  }
  const failed = (
    ccaCode: string,
    reason: string | null = null,
    message: string | null = null,
  ): SessionEnd => ({
    status: "failed",
    ccaCode,
    reason,
    message,
  });

  async function runOperation(operation: Operation, channel: Channel): Promise<SessionEnd> {
    const emit = (event: SessionEvent) => channel.onmessage(event);
    let cancelled = false;
    let wake: (() => void) | null = null;
    const abortable = <T>(promise: Promise<T>) =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) => (wake = () => reject(new Error("cancelled")))),
      ]);
    let decideResolve: (approve: boolean) => void = () => {};
    let codeResolve: (value: string) => void = () => {};
    current = {
      awaiting: "none",
      decide: (approve) => decideResolve(approve),
      code: (value) => codeResolve(value),
      cancel: () => {
        cancelled = true;
        wake?.();
        decideResolve(false);
      },
    };

    try {
      const needsConfirm =
        operation.kind !== "rename" && operation.kind !== "set-class" && operation.kind !== "set-auto-swap";
      if (needsConfirm) {
        requestSeq += 1;
        const action =
          operation.kind === "add" && operation.replace ? "account-replace" : CONFIRM_ACTION[operation.kind];
        current.awaiting = "decision";
        emit({
          kind: "confirm-required",
          requestId: requestSeq,
          method: "button",
          action,
          summary: summaryOf(operation),
          timeoutSeconds: 120,
        });
        const approved = await new Promise<boolean>((resolve) => {
          decideResolve = resolve;
        });
        current.awaiting = "none";
        if (!approved) return { status: "cancelled" };
        emit({ kind: "confirmed" });
        await sleep(step / 3);
      }

      switch (operation.kind) {
        case "swap": {
          await sleep(step);
          if (scenario === Scenario.RecentWrite) {
            return failed(
              "recent-write",
              null,
              "Something wrote the default login a few seconds ago. Retry soon.",
            );
          }
          if (scenario === Scenario.NoRoom) {
            return failed("swap-refused", null, "The account has no room left in its window.");
          }
          const from = activeId();
          setActive(operation.id);
          lastSwap = from === null ? null : { from, to: operation.id };
          return {
            status: "completed",
            result: {
              outcome: "committed",
              from,
              to: operation.id,
              journalId: "j-0001",
              messages: ["Switched."],
            },
          };
        }
        case "undo": {
          await sleep(step);
          if (lastSwap === null) return failed("failed", null, "There is no switch to undo.");
          const { from, to } = lastSwap;
          setActive(from);
          lastSwap = null;
          return {
            status: "completed",
            result: { outcome: "restored", from: to, to: from, journalId: "j-0002", messages: ["Restored."] },
          };
        }
        case "rename":
          replaceAccount(operation.id, { label: operation.label });
          return { status: "completed", result: { id: operation.id, label: operation.label } };
        case "set-class":
          replaceAccount(operation.id, { class: operation.class });
          return { status: "completed", result: { id: operation.id, class: operation.class } };
        case "set-auto-swap":
          if (find(operation.id) === undefined) return failed("unknown-account");
          replaceAccount(operation.id, { excludedFromAuto: !operation.enabled });
          return {
            status: "completed",
            result: { version: 1, id: operation.id, autoSwap: operation.enabled },
          };
        case "remove": {
          if (activeId() === operation.id) return failed("active-account");
          world.report = {
            ...world.report,
            accounts: world.report.accounts.filter((account) => account.id !== operation.id),
          };
          return { status: "completed", result: { id: operation.id } };
        }
        case "add":
          return await runAdd(operation, emit, abortable, (resolver) => {
            codeResolve = resolver;
            if (current) current.awaiting = "code";
          });
      }
    } catch {
      return { status: "cancelled" };
    } finally {
      current = null;
      void cancelled;
    }
  }

  async function runAdd(
    operation: Extract<Operation, { kind: "add" }>,
    emit: (event: SessionEvent) => void,
    abortable: <T>(promise: Promise<T>) => Promise<T>,
    waitForCode: (resolver: (value: string) => void) => void,
  ): Promise<SessionEnd> {
    const label = operation.label ?? find(operation.id)?.label ?? operation.id;
    emit({
      kind: "started",
      id: operation.id,
      label,
      class: operation.class,
      replace: operation.replace,
      steps: ["vault-login", "measurement-login"],
    });
    await abortable(sleep(step / 2));
    emit({
      kind: "browser-url",
      purpose: "vault",
      url: SIGN_IN_URL,
      host: "login.example.com",
      opened: true,
    });
    emit({ kind: "code-required", purpose: "vault", optional: true });
    const code = new Promise<string>((resolve) => waitForCode(resolve));
    const gotCode =
      scenario === Scenario.AddCode
        ? await abortable(code.then(() => true))
        : await abortable(Promise.race([code.then(() => true), sleep(step * 4).then(() => false)]));
    if (gotCode) emit({ kind: "code-received", purpose: "vault" });
    if (scenario === Scenario.LoginFailed) {
      emit({
        kind: "failed",
        stage: "vault-login",
        code: "login-failed",
        message: "The sign-in did not finish.",
      });
      return failed("login-failed");
    }
    if (scenario === Scenario.SameAccount) {
      await abortable(sleep(step));
      emit({
        kind: "failed",
        stage: "verify",
        code: "same-real-account",
        message: "This is the same real account as another one.",
      });
      return failed("same-real-account");
    }
    await abortable(sleep(step));
    emit({ kind: "measurement-login" });
    emit({
      kind: "browser-url",
      purpose: "measurement",
      url: SIGN_IN_URL,
      host: "login.example.com",
      opened: true,
    });
    await abortable(sleep(step * 2));
    emit({ kind: "stored", id: operation.id, label, class: operation.class, replaced: operation.replace });
    if (!operation.replace) {
      const added: AccountStatus = {
        id: operation.id,
        label,
        class: operation.class ?? "work",
        orgName: null,
        emailMasked: null,
        accountHash: null,
        sameRealAccountAs: [],
        state: AccountState.Unmeasured,
        inSlot: false,
        blockedReason: null,
        usage: {
          measured: false,
          measuredAt: new Date().toISOString(),
          fiveHourPercent: null,
          fiveHourResetsAt: null,
          weeklyPercent: null,
          weeklyResetsAt: null,
          blocked: false,
          blockedUntil: null,
          headroomPercent: null,
        },
      };
      world.report = { ...world.report, accounts: [...world.report.accounts, added] };
    } else {
      replaceAccount(operation.id, { state: AccountState.Unmeasured });
    }
    return {
      status: "completed",
      result: { id: operation.id, label, class: operation.class, replaced: operation.replace },
    };
  }

  function summaryOf(operation: Operation): string {
    switch (operation.kind) {
      case "swap":
        return `Switch to the account ${find(operation.id)?.label ?? operation.id}`;
      case "undo":
        return "Undo the last switch";
      case "add":
        return operation.replace
          ? `Sign in again to the account "${find(operation.id)?.label ?? operation.id}"`
          : `Add the account "${operation.label}": you will sign in twice in the browser, once to store it and once to measure its usage.`;
      case "remove":
        return `Remove the account "${find(operation.id)?.label ?? operation.id}"`;
      default:
        return "";
    }
  }

  return {
    features: scenario === Scenario.OldCca ? [] : ALL_FEATURES,
    scenario,
    /** Responde aos comandos de conta; `undefined` para os que não são daqui. */
    async handle(command: string, args: Record<string, unknown> | undefined): Promise<unknown> {
      switch (command) {
        case "account_session_start": {
          if (scenario === Scenario.OldCca)
            throw { code: "cca-version-unsupported", detail: null, ccaCode: null };
          if (current !== null) throw { code: "command-failed", detail: null, ccaCode: "busy" };
          return runOperation(args?.operation as Operation, args?.onEvent as Channel);
        }
        case "account_session_decide":
          if (current?.awaiting !== "decision") return false;
          current.decide(args?.approve === true);
          return true;
        case "account_session_code":
          if (current?.awaiting !== "code") return false;
          current.code(String(args?.code ?? ""));
          return true;
        case "account_session_cancel":
          if (current === null) return false;
          current.cancel();
          return true;
        case "account_open_browser":
          return true;
        case "claude_probe":
          return { installed: true, version: "2.1.5" };
        default:
          return undefined;
      }
    },
  };
}
