import type { AccountReading } from "../status";
import { fill } from "../status/format";
import { priorityMessagesFor } from "./messages";
import { formatRemaining, isWarning } from "./model";
import { phaseLabel, runName } from "./shared";
import { usePriorityState } from "./state";

/** Na linha da conta priorizada na bandeja: a marca "Prioridade" e quanto resta; abre os detalhes. */
export function PriorityRowMark({ reading }: { readonly reading: AccountReading }) {
  const state = usePriorityState();
  if (!state.supported || state.run?.accountId !== reading.id) return null;
  const messages = priorityMessagesFor(state.locale);
  const left = formatRemaining(state.secondsLeft);
  return (
    <button
      type="button"
      className="priority-rowmark"
      data-warning={isWarning(state.secondsLeft) || undefined}
      aria-label={fill(messages.row.open, { name: reading.name, left })}
      onClick={state.openDetails}
    >
      <span className="priority-rowmark__label">{messages.row.mark}</span>
      <span className="priority-rowmark__time">{left}</span>
    </button>
  );
}

/** Uma linha de estado da prioridade no painel da bandeja; não aparece sem prioridade. */
export function PriorityPanelLine({ readings }: { readonly readings: readonly AccountReading[] }) {
  const state = usePriorityState();
  const { run } = state;
  if (!state.supported || run === null) return null;
  const messages = priorityMessagesFor(state.locale);
  return (
    <button
      type="button"
      className="priority-line"
      data-warning={isWarning(state.secondsLeft) || undefined}
      onClick={state.openDetails}
    >
      {fill(messages.row.line, {
        name: runName(readings, run),
        state: phaseLabel(run.phase, messages),
        left: formatRemaining(state.secondsLeft),
      })}
    </button>
  );
}
