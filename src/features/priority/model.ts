/** Contas simples da prioridade: prazo, contagem regressiva, fim previsto e o aviso de últimos minutos. */
import {
  DurationProblem,
  formatHoursMinutes,
  type ParsedDuration,
  PRIORITY_DEFAULT_STOP_PERCENT,
  parseHoursMinutes,
} from "../../contracts/priority";

export const SECOND_MS = 1000;
export const MINUTE_MS = 60_000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;

/** Com 15 minutos ou menos de prazo o aviso muda para o tom de atenção. */
export const WARNING_SECONDS = 15 * SECONDS_PER_MINUTE;
/** O que "Estender" soma ao prazo. */
export const EXTEND_MINUTES = 60;
/** O padrão da caixa de prazo e os atalhos (em minutos). */
export const DEFAULT_MINUTES = 5 * MINUTES_PER_HOUR;
export const SHORTCUT_HOURS = [5, 10, 24] as const;
/** "Parar ao chegar a 99%": o percentual que a opção manda ao cca. */
export const STOP_AT_PERCENT = 99;
/** Prioridade terminada há mais que isto deixa de aparecer como aviso. */
export const END_NOTICE_MAX_AGE_MS = MS_PER_DAY;

export function stopAtFor(stopEarly: boolean): number | null {
  return stopEarly ? STOP_AT_PERCENT : null;
}

export function isEarlyStop(stopAtPercent: number): boolean {
  return stopAtPercent < PRIORITY_DEFAULT_STOP_PERCENT;
}

/** Segundos que faltam para `until`, sem passar de zero; o relógio local conta, não a leitura. */
export function secondsUntil(until: string, now: number): number {
  const end = Date.parse(until);
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.ceil((end - now) / SECOND_MS));
}

export function isWarning(secondsLeft: number): boolean {
  return secondsLeft <= WARNING_SECONDS;
}

const two = (value: number) => String(value).padStart(2, "0");

/** `03:41:12`, para a contagem que desce a cada segundo. */
export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / SECONDS_PER_HOUR);
  const minutes = Math.floor((whole % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  return `${two(hours)}:${two(minutes)}:${two(whole % SECONDS_PER_MINUTE)}`;
}

/** `03:41`, para as frases: muda a cada minuto, então um leitor de tela não anuncia a cada segundo. */
export function formatRemaining(seconds: number): string {
  return formatHoursMinutes(Math.ceil(Math.max(0, seconds) / SECONDS_PER_MINUTE));
}

export interface DurationFields {
  readonly hours: string;
  readonly minutes: string;
}

export function fieldsOf(totalMinutes: number): DurationFields {
  return {
    hours: two(Math.floor(totalMinutes / MINUTES_PER_HOUR)),
    minutes: two(totalMinutes % MINUTES_PER_HOUR),
  };
}

const DIGITS = /^\d+$/;

/** Junta as duas caixas em `hh:mm` e confere com a regra do contrato (00:15 a 72:00). */
export function readFields(fields: DurationFields): ParsedDuration {
  const hours = fields.hours.trim();
  const minutes = fields.minutes.trim();
  if (!DIGITS.test(hours) || !DIGITS.test(minutes)) return { ok: false, problem: DurationProblem.Invalid };
  return parseHoursMinutes(`${hours}:${minutes.padStart(2, "0")}`);
}

/** Em que dia cai o fim, comparado ao de hoje, no fuso da pessoa. */
export type EndDay = "today" | "tomorrow" | "later";

function dayKey(moment: Date, timeZone: string | undefined): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
  const [year = 0, month = 1, day = 1] = parts.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function endDay(end: Date, now: Date, timeZone: string | undefined): EndDay {
  const gap = dayKey(end, timeZone) - dayKey(now, timeZone);
  if (gap <= 0) return "today";
  return gap === 1 ? "tomorrow" : "later";
}

/** Um motivo de fim é recente quando terminou há menos de um dia. */
export function isRecentEnd(at: string, now: number): boolean {
  const ended = Date.parse(at);
  return !Number.isNaN(ended) && now - ended >= 0 && now - ended <= END_NOTICE_MAX_AGE_MS;
}

/** Quanto falta até uma renovação, em horas inteiras (ou minutos, quando falta menos de uma hora). */
export function untilText(
  at: string,
  now: number,
): { readonly unit: "hours" | "minutes"; readonly value: number } {
  const gap = Date.parse(at) - now;
  const minutes = Number.isNaN(gap) ? 1 : Math.max(1, Math.round(gap / MINUTE_MS));
  return minutes >= MINUTES_PER_HOUR
    ? { unit: "hours", value: Math.round(minutes / MINUTES_PER_HOUR) }
    : { unit: "minutes", value: minutes };
}
