import { useEffect, useMemo, useState } from "react";
import { reasonOrFallback, type SimulationReport, UNKNOWN_REASON } from "../../contracts/autoSwap";
import type { SettingSpec, SettingValue } from "../../contracts/ccaSettings";
import { CcaErrorCode } from "../../contracts/errors";
import type { AutoSwapPort } from "../../contracts/gateway";
import { Banner, BannerTone, Button, ButtonVariant, Card, StateKind, StateView } from "../../ui";
import { fill } from "../status/format";
import type { SettingsMessages } from "./messages";
import { type Drafts, planChanges } from "./model";

type Phase =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | { readonly kind: "done"; readonly report: SimulationReport }
  | { readonly kind: "failed"; readonly unsupported: boolean };

/**
 * "Ver o efeito com estes valores" (AC-45): pede ao cca a decisão de agora com os valores do formulário que
 * diferem dos gravados. Nada é salvo. Ao mexer nos campos, o resultado antigo some para não valer pelo novo.
 */
export function SimulationPreview({
  port,
  specs,
  saved,
  drafts,
  messages,
}: {
  readonly port: Pick<AutoSwapPort, "readSimulation">;
  readonly specs: readonly SettingSpec[];
  readonly saved: Readonly<Record<string, SettingValue>>;
  readonly drafts: Drafts;
  readonly messages: SettingsMessages;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [invalid, setInvalid] = useState(false);

  const plan = useMemo(() => planChanges(specs, saved, drafts), [specs, saved, drafts]);
  const signature = useMemo(
    () =>
      plan.ok ? JSON.stringify(plan.changes.map((change) => [change.spec.key, change.value])) : "invalid",
    [plan],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: o resultado vale só para os valores com que foi pedido
  useEffect(() => {
    setPhase({ kind: "idle" });
    setInvalid(false);
  }, [signature]);

  async function run() {
    if (!plan.ok) return setInvalid(true);
    setInvalid(false);
    setPhase({ kind: "running" });
    const overrides = Object.fromEntries(plan.changes.map((change) => [change.spec.key, change.value]));
    const result = await port.readSimulation(
      Object.keys(overrides).length === 0 ? undefined : { with: overrides },
    );
    if (result.ok) return setPhase({ kind: "done", report: result.value });
    setPhase({ kind: "failed", unsupported: result.error.code === CcaErrorCode.Unsupported });
  }

  const sim = messages.sim;
  return (
    <div className="settings-sim">
      <div className="settings-actions">
        <Button
          variant={ButtonVariant.Secondary}
          loading={phase.kind === "running"}
          onClick={() => void run()}
        >
          {phase.kind === "running" ? sim.running : sim.button}
        </Button>
      </div>
      {invalid && <Banner tone={BannerTone.Warning}>{sim.fixFirst}</Banner>}
      {phase.kind === "failed" && (
        <StateView
          kind={StateKind.Error}
          title={sim.errorTitle}
          action={<Button onClick={() => void run()}>{sim.retry}</Button>}
        >
          {phase.unsupported ? sim.errorUnsupported : sim.errorGeneric}
        </StateView>
      )}
      {phase.kind === "done" && <Result report={phase.report} messages={messages} />}
    </div>
  );
}

function Result({
  report,
  messages,
}: {
  readonly report: SimulationReport;
  readonly messages: SettingsMessages;
}) {
  const sim = messages.sim;
  const { decision } = report;
  const actions = sim.actions as Readonly<Record<string, string>>;
  const action = actions[decision.action] ?? sim.actions.unknown;
  const reasons = sim.reasons as Readonly<Record<string, string>>;
  const code = reasonOrFallback(decision.reason);
  const reason = reasons[code] ?? reasons[UNKNOWN_REASON] ?? "";
  return (
    <Card as="section" padded>
      <div className="settings-sim__result">
        <h3 className="settings-policy__title">{sim.decisionTitle}</h3>
        <p>{fill(action, { to: decision.to ?? "", from: decision.from ?? "" })}</p>
        <p className="settings-muted">{fill(sim.because, { reason })}</p>
        <p className="settings-muted">{sim.nothingSaved}</p>
      </div>
    </Card>
  );
}
