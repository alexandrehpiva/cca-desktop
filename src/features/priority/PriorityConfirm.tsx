import type { AccountOperation } from "../../contracts/accounts";
import { formatHoursMinutes } from "../../contracts/priority";
import type { ConfirmExtra } from "../accounts/ConfirmDialog";
import type { AccountReading } from "../status";
import { fill } from "../status/format";
import { clockText, endsText } from "./endText";
import { type PriorityMessages, priorityMessagesFor } from "./messages";
import { formatRemaining, isEarlyStop } from "./model";
import { nameOf, runName } from "./shared";
import type { PriorityState } from "./state";
import { useClock } from "./useClock";

const CLOCK_MS = 30_000;

type Start = Extract<AccountOperation, { kind: "priority-start" }>;

/** O texto de confirmação ao ativar (Figura 5, à esquerda): diz exatamente o que vai acontecer, em quatro pontos. */
function StartContent({
  operation,
  state,
  readings,
}: {
  readonly operation: Start;
  readonly state: PriorityState;
  readonly readings: readonly AccountReading[];
}) {
  const messages: PriorityMessages = priorityMessagesFor(state.locale);
  const now = useClock(CLOCK_MS);
  const name = nameOf(readings, operation.id, operation.id);
  const alreadyActive = readings.find((reading) => reading.active)?.id === operation.id;
  const replaced = state.run;
  const early = operation.stopAtPercent !== null && isEarlyStop(operation.stopAtPercent);
  const points = [
    fill(alreadyActive ? messages.confirm.alreadyActive : messages.confirm.switchNow, { name }),
    fill(early ? messages.confirm.keepsEarly : messages.confirm.keeps, { name }),
    messages.confirm.relay,
    messages.confirm.ends,
  ];

  return (
    <div className="priority-confirm">
      <p>
        {fill(messages.confirm.window, {
          start: clockText(new Date(now), state.locale, state.timeZone),
          ends: endsText(messages, operation.minutes, now, state.locale, state.timeZone),
        })}
      </p>
      {replaced !== null && (
        <p className="priority-confirm__replace">
          {fill(messages.confirm.replaces, {
            name: runName(readings, replaced),
            left: formatRemaining(state.secondsLeft),
          })}
        </p>
      )}
      <ol className="priority-confirm__points">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ol>
    </div>
  );
}

/**
 * O que a prioridade acrescenta à janela de confirmação das contas: o texto próprio de `priority-start` e, quando
 * uma prioridade roda, a frase "Isto encerra a prioridade da Conta X (restam hh:mm)" na troca manual (AC-50).
 */
export function priorityConfirmExtra(
  operation: AccountOperation | null,
  state: PriorityState,
  readings: readonly AccountReading[],
): ConfirmExtra | undefined {
  if (!state.supported || operation === null) return undefined;
  const messages = priorityMessagesFor(state.locale);
  if (operation.kind === "priority-start") {
    return {
      title: fill(messages.confirm.title, {
        name: nameOf(readings, operation.id, operation.id),
        duration: formatHoursMinutes(operation.minutes),
      }),
      content: <StartContent operation={operation} state={state} readings={readings} />,
    };
  }
  const endsPriority =
    state.run !== null &&
    (operation.kind === "undo" || (operation.kind === "swap" && operation.id !== state.run.accountId));
  if (endsPriority && state.run !== null) {
    return {
      note: fill(messages.swapNote, {
        name: runName(readings, state.run),
        left: formatRemaining(state.secondsLeft),
      }),
    };
  }
  return undefined;
}
