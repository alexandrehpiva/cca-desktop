import { PriorityPhase, type PriorityRun, PriorityWaitingKind } from "../../contracts/priority";
import { Banner, BannerTone, Button, ButtonVariant } from "../../ui";
import type { AccountReading } from "../status";
import { fill } from "../status/format";
import { endReasonText, type PriorityMessages, priorityMessagesFor } from "./messages";
import { EXTEND_MINUTES, formatRemaining, isWarning } from "./model";
import { moment, nameOf, percentText, phaseLabel, runName, whenText } from "./shared";
import { type PriorityState, usePriorityState } from "./state";

const WAITING_TEXT = {
  [PriorityWaitingKind.Folder]: ["waitingFolder", "waitingFolderRule"],
  [PriorityWaitingKind.Reserved]: ["waitingReserved", "waitingReservedRule"],
  [PriorityWaitingKind.Guard]: ["waitingGuard", "waitingGuardRule"],
} as const;

function toneOf(run: PriorityRun, secondsLeft: number): BannerTone {
  if (run.phase === PriorityPhase.Waiting || isWarning(secondsLeft)) return BannerTone.Warning;
  return run.phase === PriorityPhase.Relaying ? BannerTone.Info : BannerTone.Success;
}

function waitingLines(
  messages: PriorityMessages,
  run: PriorityRun,
  name: string,
): { readonly why: string; readonly rule: string | null } {
  const entry = run.waiting === null ? undefined : WAITING_TEXT[run.waiting.kind];
  if (entry === undefined) return { why: messages.banner.waitingUnknown, rule: null };
  return { why: fill(messages.banner[entry[0]], { name }), rule: messages.banner[entry[1]] };
}

function relayingLine(
  messages: PriorityMessages,
  name: string,
  returnAt: string | null,
  other: string | null,
): string {
  if (returnAt === null) return fill(messages.banner.relayingNoReturn, { name });
  return other === null
    ? fill(messages.banner.relayingNoOther, { name, returnAt })
    : fill(messages.banner.relaying, { name, returnAt, other });
}

function bannerLines(
  state: PriorityState,
  messages: PriorityMessages,
  run: PriorityRun,
  readings: readonly AccountReading[],
): readonly string[] {
  const name = runName(readings, run);
  const left = formatRemaining(state.secondsLeft);
  switch (run.phase) {
    case PriorityPhase.Relaying: {
      const other =
        run.relayingTo === null ? null : nameOf(readings, run.relayingTo, messages.banner.otherAccount);
      const returnAt = run.returnAt === null ? null : moment(state, run.returnAt);
      const first = relayingLine(messages, name, returnAt, other);
      const lines = [first, fill(messages.banner.relayingDetail, { name, left })];
      const hint = state.status?.expiringElsewhere;
      if (hint !== undefined && hint !== null) {
        lines.push(
          fill(messages.banner.expiring, {
            name: nameOf(readings, hint.accountId, messages.banner.otherAccount),
            when: whenText(messages, hint.resetsAt, state.now),
            left: String(Math.round(hint.weekLeftPercent)),
          }),
        );
      }
      return lines;
    }
    case PriorityPhase.Waiting: {
      const waiting = waitingLines(messages, run, name);
      return [
        fill(messages.banner.waiting, { name, why: waiting.why }),
        ...(waiting.rule === null ? [] : [waiting.rule]),
      ];
    }
    default: {
      const reading = readings.find((candidate) => candidate.id === run.accountId);
      return [
        fill(messages.banner.holding, { name, left, end: moment(state, run.until) }),
        fill(messages.banner.holdingDetail, {
          five: percentText(reading?.fiveHour?.percent, messages),
          week: percentText(reading?.weekly?.percent, messages),
        }),
      ];
    }
  }
}

/** Banner da prioridade na tela Contas: o estado, o prazo e o que acontece, com Estender e Encerrar sem confirmação. */
export function PriorityBanner({ readings }: { readonly readings: readonly AccountReading[] }) {
  const state = usePriorityState();
  const messages = priorityMessagesFor(state.locale);

  if (state.outdated) return <p className="priority-hint">{messages.outdated}</p>;
  if (!state.supported) return null;

  const { run, ended } = state;
  return (
    <div className="priority-banner">
      {run === null && ended !== null && (
        <Banner tone={BannerTone.Info} onDismiss={state.dismissEnded} dismissLabel={messages.ended.dismiss}>
          {fill(endReasonText(messages, ended.reason), {
            name: nameOf(readings, ended.accountId, messages.ended.anAccount),
          })}
        </Banner>
      )}
      {run !== null && (
        <section aria-label={messages.banner.heading} data-phase={run.phase}>
          <Banner
            tone={toneOf(run, state.secondsLeft)}
            title={`${messages.banner.heading} · ${phaseLabel(run.phase, messages)}`}
          >
            {bannerLines(state, messages, run, readings).map((line) => (
              <span className="priority-banner__line" key={line}>
                {line}
              </span>
            ))}
          </Banner>
          <div className="priority-banner__actions">
            <Button size="sm" disabled={state.busy} onClick={() => state.extend(EXTEND_MINUTES)}>
              {messages.banner.extend}
            </Button>
            <Button size="sm" disabled={state.busy} onClick={state.stop}>
              {messages.banner.stop}
            </Button>
            <Button size="sm" variant={ButtonVariant.Ghost} onClick={state.openDetails}>
              {messages.banner.details}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
