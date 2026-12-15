import { PriorityPhase } from "../../contracts/priority";
import { Badge, BadgeTone, Button, ButtonVariant, Dialog } from "../../ui";
import type { AccountReading } from "../status";
import { fill, formatMoment } from "../status/format";
import { priorityMessagesFor } from "./messages";
import { EXTEND_MINUTES, formatCountdown, isEarlyStop } from "./model";
import { moment, percentText, phaseLabel, runName } from "./shared";
import { usePriorityState } from "./state";

function Row({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className="priority-popover__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Os detalhes da prioridade (Figura 5, à direita): contagem regressiva, a janela de 5 h e a semana, o que acontece se
 * a janela encher, Estender e Encerrar. Abre pelo banner e pela linha da bandeja.
 */
export function PriorityPopover({ readings }: { readonly readings: readonly AccountReading[] }) {
  const state = usePriorityState();
  const { run } = state;
  const messages = priorityMessagesFor(state.locale);
  const open = state.supported && state.detailsOpen && run !== null;

  if (!state.supported || run === null) return null;
  const name = runName(readings, run);
  const reading = readings.find((candidate) => candidate.id === run.accountId);
  const renews = (at: Date | null | undefined) =>
    at === null || at === undefined
      ? ""
      : ` · ${fill(messages.popover.renews, {
          when: formatMoment(at, new Date(state.now), state.locale, state.timeZone),
        })}`;
  return (
    <Dialog
      open={open}
      title={fill(messages.popover.title, { name })}
      onClose={state.closeDetails}
      closeLabel={messages.popover.close}
      footer={
        <>
          <Button disabled={state.busy} onClick={() => state.extend(EXTEND_MINUTES)}>
            {messages.banner.extend}
          </Button>
          <Button
            variant={ButtonVariant.Primary}
            disabled={state.busy}
            onClick={() => {
              state.closeDetails();
              state.stop();
            }}
          >
            {messages.banner.stop}
          </Button>
        </>
      }
    >
      <div className="priority-popover">
        <Badge tone={run.phase === PriorityPhase.Waiting ? BadgeTone.Warning : BadgeTone.Accent}>
          {phaseLabel(run.phase, messages)}
        </Badge>
        <p className="priority-popover__time" role="timer" aria-live="off">
          {formatCountdown(state.secondsLeft)}
        </p>
        <p className="priority-popover__sub">
          {messages.popover.left} · {fill(messages.popover.endsAt, { end: moment(state, run.until) })}
        </p>
        <dl className="priority-popover__list">
          <Row label={messages.popover.fiveHours}>
            {`${percentText(reading?.fiveHour?.percent, messages)}${renews(reading?.fiveHour?.resetsAt)}`}
          </Row>
          <Row label={messages.popover.week}>
            {`${percentText(reading?.weekly?.percent, messages)}${renews(reading?.weekly?.resetsAt)}`}
          </Row>
          <Row label={messages.popover.ifFull}>{messages.popover.ifFullText}</Row>
          {isEarlyStop(run.stopAtPercent) && (
            <Row label={messages.popover.stopsAt}>{messages.popover.stopsAtText}</Row>
          )}
        </dl>
      </div>
    </Dialog>
  );
}
