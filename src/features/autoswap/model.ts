/** Do que o cca informa ao texto do painel da troca automática. Só números lidos viram número; o resto fica sem valor. */
import {
  AutoAction,
  type DecisionEntry,
  isKnownReason,
  rejectionOrFallback,
  UNKNOWN_REASON,
} from "../../contracts/autoSwap";
import type { GuardStatus } from "../../contracts/health";
import type { PriorityRun } from "../../contracts/priority";
import { PriorityPhase, PriorityWaitingKind } from "../../contracts/priority";
import type { Locale } from "../../i18n";
import { fill, formatMoment } from "../status/format";
import type { AutoSwapMessages } from "./messages";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

export interface TimeContext {
  readonly locale: Locale;
  readonly now: Date;
  readonly timeZone?: string | undefined;
}

/** "38 s", "4 min", "2 h 20 min". Nunca negativo. */
export function durationText(messages: AutoSwapMessages, seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < SECONDS_PER_MINUTE) return fill(messages.units.seconds, { n: String(total) });
  const minutes = Math.round(total / SECONDS_PER_MINUTE);
  if (minutes < MINUTES_PER_HOUR) return fill(messages.units.minutes, { n: String(minutes) });
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return rest === 0
    ? fill(messages.units.hours, { h: String(hours) })
    : fill(messages.units.hoursMinutes, { h: String(hours), m: String(rest) });
}

/** "hh:mm" de um prazo restante, como a prioridade o mostra. */
export function clockLeft(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / SECONDS_PER_MINUTE));
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return `${String(hours).padStart(2, "0")}:${String(minutes % MINUTES_PER_HOUR).padStart(2, "0")}`;
}

export function modeText(messages: AutoSwapMessages, mode: string | undefined): string {
  const known = messages.modes as Readonly<Record<string, string>>;
  return mode === undefined ? messages.modes.default : (known[mode] ?? messages.modes.unknown);
}

export function reasonText(messages: AutoSwapMessages, code: string | null | undefined): string {
  if (code === null || code === undefined || !isKnownReason(code)) return messages.reasons[UNKNOWN_REASON];
  return messages.reasons[code];
}

/** `blocked-until <instante>` traz o instante; devolve-o quando é válido. */
function blockedUntil(raw: string): Date | null {
  const match = /^blocked-until\s+(\S+)$/.exec(raw);
  if (match === null) return null;
  const date = new Date(match[1] ?? "");
  return Number.isNaN(date.getTime()) ? null : date;
}

export function rejectionText(messages: AutoSwapMessages, raw: string, time: TimeContext): string {
  const code = rejectionOrFallback(raw);
  if (code === "blocked") {
    const until = blockedUntil(raw);
    return until === null
      ? messages.rejections.blocked
      : fill(messages.rejections.blockedUntil, {
          when: formatMoment(until, time.now, time.locale, time.timeZone),
        });
  }
  return messages.rejections[code];
}

/** A troca que de fato aconteceu mais recente: `applied` verdadeiro (ou ausente em registros antigos) e ação `swap`. */
export function lastAppliedSwap(decisions: readonly DecisionEntry[]): DecisionEntry | null {
  return decisions.find((entry) => entry.action === AutoAction.Swap && entry.applied !== false) ?? null;
}

export function originText(messages: AutoSwapMessages, origin: string | undefined): string {
  if (origin === undefined) return "";
  const known = messages.origins as Readonly<Record<string, string>>;
  return known[origin] ?? "";
}

/** Quanto falta para a próxima avaliação; "agora" quando o instante já passou. */
export function nextCheckText(messages: AutoSwapMessages, nextCheckAt: string | null, now: Date): string {
  if (nextCheckAt === null) return messages.nextCheck.none;
  const at = new Date(nextCheckAt).getTime();
  if (Number.isNaN(at)) return messages.nextCheck.none;
  const seconds = (at - now.getTime()) / MS_PER_SECOND;
  return seconds <= 0
    ? messages.nextCheck.now
    : fill(messages.nextCheck.in, { time: durationText(messages, seconds) });
}

/** Idade de uma medida em linguagem de gente; sem instante, nada (nunca um número inventado). */
export function ageText(messages: AutoSwapMessages, measuredAt: string | null, now: Date): string | null {
  if (measuredAt === null) return null;
  const at = new Date(measuredAt).getTime();
  if (Number.isNaN(at)) return null;
  return fill(messages.lastMeasured.ago, {
    age: durationText(messages, (now.getTime() - at) / MS_PER_SECOND),
  });
}

export function tierText(messages: AutoSwapMessages, tier: string): string {
  const known = messages.ranking.tiers as Readonly<Record<string, string>>;
  return known[tier] ?? messages.ranking.tiers.unknown;
}

export function guardText(messages: AutoSwapMessages, guard: GuardStatus | null): string {
  if (guard === null) return messages.guard.unread;
  if (guard.paused !== null) {
    const reasons = messages.guard.reasons as Readonly<Record<string, string>>;
    const why = reasons[guard.paused.reason] ?? messages.guard.reasons.other;
    return fill(messages.guard.pausedWhy, { why });
  }
  const checked = guard.lastCheck;
  const version = checked?.ok === true ? checked.versions.at(-1) : undefined;
  return version === undefined ? messages.guard.free : fill(messages.guard.freeChecked, { version });
}

export function priorityText(
  messages: AutoSwapMessages,
  run: PriorityRun | null | undefined,
  nameOf: (id: string) => string,
  time: TimeContext,
): string {
  if (run === null || run === undefined) return messages.priority.none;
  const name = nameOf(run.accountId);
  const left = clockLeft(run.remainingSeconds);
  const moment = (iso: string) => formatMoment(new Date(iso), time.now, time.locale, time.timeZone);
  switch (run.phase) {
    case PriorityPhase.Holding:
      return fill(messages.priority.holding, { name, until: moment(run.until), left });
    case PriorityPhase.Relaying:
      return run.returnAt === null
        ? fill(messages.priority.relayingNoTime, { name, left })
        : fill(messages.priority.relaying, { name, returnAt: moment(run.returnAt), left });
    default: {
      const kinds = messages.priority.waitingKinds as Readonly<Record<string, string>>;
      const kind = run.waiting?.kind;
      const known: string[] = Object.values(PriorityWaitingKind);
      const why = kinds[kind !== undefined && known.includes(kind) ? kind : "unknown"] ?? "";
      return fill(messages.priority.waiting, { name, why, left });
    }
  }
}
