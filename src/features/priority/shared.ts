/** Pequenas peças de texto que o banner, o popover e a bandeja repetem. */
import { PriorityPhase, type PriorityRun } from "../../contracts/priority";
import type { AccountReading } from "../status";
import { fill, formatMoment } from "../status/format";
import type { PriorityMessages } from "./messages";
import { untilText } from "./model";
import type { PriorityState } from "./state";

export function nameOf(
  readings: readonly AccountReading[],
  accountId: string | null,
  fallback: string,
): string {
  if (accountId === null) return fallback;
  return readings.find((reading) => reading.id === accountId)?.name ?? fallback;
}

/** O nome da conta priorizada: o da lista de contas, ou o rótulo que o cca guardou com a prioridade. */
export function runName(readings: readonly AccountReading[], run: PriorityRun): string {
  return nameOf(readings, run.accountId, run.label);
}

export function moment(state: PriorityState, instant: string): string {
  return formatMoment(new Date(instant), new Date(state.now), state.locale, state.timeZone);
}

export function percentText(percent: number | null | undefined, messages: PriorityMessages): string {
  return percent === null || percent === undefined ? messages.banner.unmeasured : `${Math.round(percent)}%`;
}

/** "6 h" ou "40 min": quanto falta para uma renovação, sem inventar precisão. */
export function whenText(messages: PriorityMessages, at: string, now: number): string {
  const left = untilText(at, now);
  return fill(left.unit === "hours" ? messages.banner.inHours : messages.banner.inMinutes, {
    count: String(left.value),
  });
}

export function phaseLabel(phase: PriorityPhase, messages: PriorityMessages): string {
  switch (phase) {
    case PriorityPhase.Relaying:
      return messages.banner.stateRelaying;
    case PriorityPhase.Waiting:
      return messages.banner.stateWaiting;
    default:
      return messages.banner.stateHolding;
  }
}
