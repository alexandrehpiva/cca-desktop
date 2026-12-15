import { describe, expect, it } from "vitest";
import type { SessionEvent } from "../src/contracts/accounts";
import { CcaErrorCode } from "../src/contracts/errors";
import {
  accountIdFor,
  INITIAL_PROGRESS,
  labelProblem,
  outcomeOf,
  reduceProgress,
  requiredFeatures,
  stepStates,
  summarizeSwap,
} from "../src/features/accounts/model";

describe("account id from the name", () => {
  it("given a name with accents, spaces and capitals, when the id is made, then it follows the rule of cca", () => {
    expect(accountIdFor("Conta Pessoal Açaí", [])).toBe("conta-pessoal-acai");
  });

  it("given a name that clashes with an existing account, when the id is made, then a number is added", () => {
    expect(accountIdFor("Conta A", ["conta-a"])).toBe("conta-a-2");
    expect(accountIdFor("Conta A", ["conta-a", "conta-a-2"])).toBe("conta-a-3");
  });

  it("given an existing account, when another name would take its measurement id, then it is avoided", () => {
    expect(accountIdFor("Conta A measure", ["conta-a"])).toBe("conta-a-measure-2");
    expect(accountIdFor("Conta", ["conta-measure"])).toBe("conta-2");
  });

  it("given a name with nothing usable, when the id is made, then there is still a valid id", () => {
    expect(accountIdFor("???", [])).toBe("account");
  });

  it("given a very long name, when the id is made, then it stays within the limit of cca even with a number", () => {
    const id = accountIdFor("x".repeat(80), ["x".repeat(32)]);

    expect(id.length).toBeLessThanOrEqual(40);
    expect(id).toMatch(/^[a-z0-9][a-z0-9_-]*$/);
  });
});

describe("name rules", () => {
  it.each([
    ["", "required"],
    ["   ", "required"],
    ["-x", "dash"],
    ["n".repeat(81), "too-long"],
    ["Conta A", null],
  ])("given the name %j, when checked, then the problem is %s", (label, problem) => {
    expect(labelProblem(label)).toBe(problem);
  });
});

describe("what each operation needs from cca", () => {
  it("given the operations, when asked, then each names the functions cca must offer", () => {
    expect(requiredFeatures({ kind: "swap", id: "a" })).toEqual(["swap-json", "app-confirm"]);
    expect(requiredFeatures({ kind: "add", id: "a", label: "A", class: "work", replace: false })).toEqual([
      "account-events",
      "app-confirm",
    ]);
    expect(requiredFeatures({ kind: "rename", id: "a", label: "B" })).toEqual(["account-manage"]);
    expect(requiredFeatures({ kind: "remove", id: "a" })).toEqual(["account-manage", "app-confirm"]);
  });

  it("given the automatic swap switch of an account, when asked, then only the automatic modes are needed and nothing to confirm", () => {
    expect(requiredFeatures({ kind: "set-auto-swap", id: "a", enabled: false })).toEqual(["auto-modes"]);
  });
});

describe("how an operation ended", () => {
  it("given the stable code of a refusal, when mapped, then it is kept for the screen to translate", () => {
    const outcome = outcomeOf({
      ok: true,
      value: { status: "failed", ccaCode: "recent-write", reason: null, message: "x" },
    });

    expect(outcome).toEqual({ kind: "refused", code: "recent-write", message: "x" });
  });

  it.each([
    ["denied", "declined"],
    ["timeout", "expired"],
    ["no-answer", "expired"],
    ["expired", "expired"],
  ])("given not-confirmed because of %s, when mapped, then it is %s", (reason, kind) => {
    const outcome = outcomeOf({
      ok: true,
      value: { status: "failed", ccaCode: "not-confirmed", reason, message: null },
    });

    expect(outcome.kind).toBe(kind);
  });

  it("given a cca that is too old or missing, when mapped, then each has its own outcome", () => {
    const failure = (code: CcaErrorCode, ccaCode: string | null = null) =>
      outcomeOf({ ok: false, error: { code, detail: null, ccaCode } }).kind;

    expect(failure(CcaErrorCode.Unsupported)).toBe("outdated");
    expect(failure(CcaErrorCode.NotInstalled)).toBe("missing");
    expect(failure(CcaErrorCode.EnvironmentUnavailable)).toBe("unavailable");
    expect(failure(CcaErrorCode.CommandFailed, "busy")).toBe("busy");
    expect(failure(CcaErrorCode.BadOutput)).toBe("error");
  });

  it("given the swap result of cca, when summarized, then a commit, a restore and a no-op are told apart", () => {
    expect(summarizeSwap({ outcome: "committed", to: "b" })).toEqual({ kind: "switched", to: "b" });
    expect(summarizeSwap({ outcome: "restored", to: "a" })).toEqual({ kind: "restored", to: "a" });
    expect(summarizeSwap({ outcome: "noop", to: "a" })).toEqual({ kind: "noop", to: "a" });
    expect(summarizeSwap({ outcome: "rolled_back" })).toEqual({ kind: "unknown" });
  });
});

describe("progress of an account being added", () => {
  const play = (events: readonly SessionEvent[]) => events.reduce(reduceProgress, INITIAL_PROGRESS);

  it("given the events of a full sign-in, when played, then the steps go from confirmation to saved in order", () => {
    const events: SessionEvent[] = [
      { kind: "confirmed" },
      {
        kind: "started",
        id: "a",
        label: "A",
        class: "work",
        replace: false,
        steps: ["vault-login", "measurement-login"],
      },
      {
        kind: "browser-url",
        purpose: "vault",
        url: "https://login.example.com/x",
        host: "login.example.com",
        opened: true,
      },
      { kind: "code-required", purpose: "vault", optional: true },
    ];

    expect(stepStates(play(events.slice(0, 1))).map((s) => s.state)).toEqual([
      "done",
      "active",
      "pending",
      "pending",
    ]);
    const waiting = play(events);
    expect(waiting.code).toEqual({ purpose: "vault", state: "needed" });
    expect(waiting.browser.vault?.host).toBe("login.example.com");

    const later = play([
      ...events,
      { kind: "code-received", purpose: "vault" },
      { kind: "measurement-login" },
      { kind: "stored", id: "a", label: "A", class: "work", replaced: false },
    ]);
    expect(stepStates(later).map((s) => s.state)).toEqual(["done", "done", "done", "done"]);
  });

  it("given a cca that signs in only once, when started, then the measurement step is not listed", () => {
    const progress = play([
      { kind: "started", id: "a", label: "A", class: null, replace: true, steps: ["vault-login"] },
    ]);

    expect(stepStates(progress).map((s) => s.key)).toEqual(["confirm", "vault", "stored"]);
  });

  it("given a failure after the second sign-in, when played, then the measurement step is the one that did not finish", () => {
    const progress = play([
      { kind: "confirmed" },
      {
        kind: "started",
        id: "a",
        label: "A",
        class: null,
        replace: false,
        steps: ["vault-login", "measurement-login"],
      },
      { kind: "measurement-login" },
      { kind: "failed", stage: "verify", code: "identity-mismatch", message: "x" },
    ]);

    expect(stepStates(progress).find((s) => s.state === "failed")?.key).toBe("measurement");
  });

  it("given an address that was not safe to open, when played, then it is flagged and no address is kept", () => {
    const progress = play([{ kind: "browser-url", purpose: "vault", url: "", host: "", opened: false }]);

    expect(progress.unsafeAddress).toBe(true);
    expect(progress.browser.vault).toBeUndefined();
  });
});
