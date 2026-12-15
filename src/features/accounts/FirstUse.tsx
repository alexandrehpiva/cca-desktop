import { useCallback, useEffect, useState } from "react";
import type { ClaudeProbe } from "../../contracts/accounts";
import { CcaErrorCode } from "../../contracts/errors";
import { offers } from "../../platform/cca";
import { Button, ButtonVariant, Card, Icon, Spinner } from "../../ui";
import type { SetupReason } from "../status";
import { fill } from "../status/format";
import { useAccountActions } from "./context";
import type { AccountsMessages } from "./messages";
import { requiredFeatures } from "./model";

type Check = {
  readonly state: "checking" | "ok" | "problem";
  readonly text: string;
  readonly how?: string;
  readonly command?: string;
};

/** Os mesmos nomes de função que as operações pedem, juntos: o app precisa de todos para o primeiro cadastro. */
const FIRST_USE_FEATURES = requiredFeatures({
  kind: "add",
  id: "x",
  label: "x",
  class: "work",
  replace: false,
});

function ccaCheck(
  messages: AccountsMessages,
  reason: SetupReason,
  capability: ReturnType<typeof useAccountActions>["capability"],
): Check {
  const f = messages.firstUse;
  const code =
    reason.kind === "error" ? reason.code : capability.state === "failed" ? capability.error.code : null;
  if (code === CcaErrorCode.NotInstalled)
    return { state: "problem", text: f.ccaMissing, how: f.ccaMissingHow };
  if (code === CcaErrorCode.EnvironmentUnavailable) {
    return { state: "problem", text: f.ccaEnvironment, how: f.ccaEnvironmentHow };
  }
  if (code === CcaErrorCode.Unsupported) {
    return { state: "problem", text: f.ccaOutdated, how: f.ccaOutdatedHow, command: f.ccaOutdatedCommand };
  }
  if (capability.state === "checking") return { state: "checking", text: f.checking };
  if (capability.state === "failed") return { state: "problem", text: f.ccaUnknown, how: f.ccaUnknownHow };
  const { compatibility } = capability;
  const supported = FIRST_USE_FEATURES.every((feature) =>
    offers(compatibility, feature as Parameters<typeof offers>[1]),
  );
  if (!supported) {
    return { state: "problem", text: f.ccaOutdated, how: f.ccaOutdatedHow, command: f.ccaOutdatedCommand };
  }
  return {
    state: "ok",
    text:
      compatibility.kind === "current"
        ? fill(f.ccaOkVersion, { version: compatibility.ccaVersion })
        : f.ccaOk,
  };
}

function claudeCheck(messages: AccountsMessages, probe: ClaudeProbe | "checking" | "unknown"): Check {
  const f = messages.firstUse;
  if (probe === "checking") return { state: "checking", text: f.checking };
  if (probe === "unknown") return { state: "problem", text: f.ccaUnknown, how: f.ccaUnknownHow };
  if (!probe.installed) return { state: "problem", text: f.claudeMissing, how: f.claudeMissingHow };
  return {
    state: "ok",
    text: probe.version === null ? f.claudeOk : fill(f.claudeOkVersion, { version: probe.version }),
  };
}

function CheckRow({ check }: { readonly check: Check }) {
  return (
    <li className="accounts-check" data-state={check.state}>
      {check.state === "checking" ? (
        <Spinner label={check.text} />
      ) : (
        <Icon name={check.state === "ok" ? "check" : "alert"} />
      )}
      <div className="accounts-check__text">
        <span>{check.text}</span>
        {check.how !== undefined && <span className="accounts-muted">{check.how}</span>}
        {check.command !== undefined && <code className="accounts-code-line">{check.command}</code>}
      </div>
    </li>
  );
}

/** Primeiro uso (AC-07): confere o cca e o Claude Code, explica o que falta e leva ao primeiro cadastro. */
export function FirstUse({ reason }: { readonly reason: SetupReason }) {
  const actions = useAccountActions();
  const { messages, capability } = actions;
  const [claude, setClaude] = useState<ClaudeProbe | "checking" | "unknown">("checking");

  const probeClaude = actions.probeClaude;
  const checkClaude = useCallback(() => {
    setClaude("checking");
    void probeClaude().then((result) => setClaude(result.ok ? result.value : "unknown"));
  }, [probeClaude]);
  useEffect(() => {
    checkClaude();
  }, [checkClaude]);

  const cca = ccaCheck(messages, reason, capability);
  const claudeResult = claudeCheck(messages, claude);
  const ready = cca.state === "ok" && claudeResult.state === "ok";
  const f = messages.firstUse;

  return (
    <Card as="section" aria-labelledby="first-use-title">
      <div className="accounts-first-use">
        <div>
          <h2 className="status-section-title" id="first-use-title">
            {f.title}
          </h2>
          <p className="accounts-muted">{f.intro}</p>
        </div>
        <ul className="accounts-checks" aria-label={f.checkLabel}>
          <CheckRow check={cca} />
          <CheckRow check={claudeResult} />
        </ul>
        {ready && <p role="status">{f.ready}</p>}
        <div className="accounts-first-use__actions">
          {ready && (
            <Button
              variant={ButtonVariant.Primary}
              icon="plus"
              disabled={actions.busy}
              onClick={actions.openAdd}
            >
              {f.start}
            </Button>
          )}
          <Button
            icon="refresh"
            onClick={() => {
              actions.recheck();
              checkClaude();
            }}
          >
            {f.checkAgain}
          </Button>
        </div>
        {ready && <p className="accounts-muted">{f.startHint}</p>}
      </div>
    </Card>
  );
}
