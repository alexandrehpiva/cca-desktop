/**
 * Prioridade de uma conta (`cca priority status|start|stop|extend`, versão 1; docs/contract-cca.md e o
 * APP-PROTOCOL.md do cca). Campos novos do cca são ignorados; um motivo de fim que o app não conhece continua sendo
 * lido (a tela mostra um texto genérico).
 */
import { z } from "zod";

const instant = z.string().min(1);

/** Em que ponto a prioridade está: a conta está no slot, passou a vez porque a janela de 5 h encheu, ou algo impede. */
export const PriorityPhase = { Holding: "holding", Relaying: "relaying", Waiting: "waiting" } as const;
export type PriorityPhase = (typeof PriorityPhase)[keyof typeof PriorityPhase];

/** O que impede a prioridade de ter a conta no slot: política de pastas, reserva da conta ou pausa do vigia. */
export const PriorityWaitingKind = { Folder: "folder", Reserved: "reserved", Guard: "guard" } as const;
export type PriorityWaitingKind = (typeof PriorityWaitingKind)[keyof typeof PriorityWaitingKind];

export const PriorityEndReason = {
  Cancelled: "cancelled",
  Expired: "expired",
  WeekExhausted: "week-exhausted",
  LoginInvalid: "login-invalid",
  Replaced: "replaced",
  ManualSwap: "manual-swap",
  AccountRemoved: "account-removed",
} as const;
export type PriorityEndReason = (typeof PriorityEndReason)[keyof typeof PriorityEndReason];

const KNOWN_END_REASONS: ReadonlySet<string> = new Set(Object.values(PriorityEndReason));

/** Um motivo de fim que este app não conhece vira `null`: a tela escolhe o texto genérico. */
export function knownEndReason(reason: string): PriorityEndReason | null {
  return KNOWN_END_REASONS.has(reason) ? (reason as PriorityEndReason) : null;
}

export const priorityWaitingSchema = z.object({
  kind: z.enum(PriorityWaitingKind),
  detail: z.string().nullish(),
});

export const priorityRunSchema = z.object({
  accountId: z.string().min(1),
  label: z.string(),
  startedAt: instant,
  until: instant,
  remainingSeconds: z.number().nonnegative(),
  /** Percentual da janela de 5 h em que a prioridade deixa a conta ir (100 = só quando enche). */
  stopAtPercent: z.number(),
  phase: z.enum(PriorityPhase),
  phaseSince: instant,
  waiting: priorityWaitingSchema.nullable(),
  /** Em `relaying`: a conta que a regra normal usa enquanto a janela de 5 h da prioridade não reabre. */
  relayingTo: z.string().nullable(),
  /** Em `relaying`: quando a janela de 5 h reabre e a prioridade volta. */
  returnAt: instant.nullable(),
  origin: z.string(),
});
export type PriorityRun = z.infer<typeof priorityRunSchema>;

export const priorityEndSchema = z.object({
  accountId: z.string().min(1),
  at: instant,
  reason: z.string(),
});

/** Outra conta cuja semana está para expirar com sobra (o app a oferece ao priorizar). */
export const expiringElsewhereSchema = z.object({
  accountId: z.string().min(1),
  weekLeftPercent: z.number(),
  resetsAt: instant,
});
export type ExpiringElsewhere = z.infer<typeof expiringElsewhereSchema>;

export const priorityStatusSchema = z.object({
  version: z.literal(1),
  active: z.boolean(),
  priority: priorityRunSchema.nullable(),
  lastEnd: priorityEndSchema.nullish(),
  expiringElsewhere: expiringElsewhereSchema.nullish(),
});
export type PriorityStatus = z.infer<typeof priorityStatusSchema>;

/** Duração de uma prioridade, em minutos: de 00:15 a 72:00. */
export const PRIORITY_MIN_MINUTES = 15;
export const PRIORITY_MAX_MINUTES = 72 * 60;
export const PRIORITY_DEFAULT_STOP_PERCENT = 100;

export const DurationProblem = { Invalid: "invalid", TooShort: "too-short", TooLong: "too-long" } as const;
export type DurationProblem = (typeof DurationProblem)[keyof typeof DurationProblem];

export type ParsedDuration =
  | { readonly ok: true; readonly minutes: number }
  | { readonly ok: false; readonly problem: DurationProblem };

const HOURS_MINUTES = /^(\d{1,2}):([0-5]\d)$/;
const MINUTES_PER_HOUR = 60;

/** Lê `hh:mm` (1 ou 2 dígitos de hora, 2 de minuto) e confere os limites da prioridade. */
export function parseHoursMinutes(text: string): ParsedDuration {
  const match = HOURS_MINUTES.exec(text.trim());
  if (match === null) return { ok: false, problem: DurationProblem.Invalid };
  const minutes = Number(match[1]) * MINUTES_PER_HOUR + Number(match[2]);
  if (minutes < PRIORITY_MIN_MINUTES) return { ok: false, problem: DurationProblem.TooShort };
  if (minutes > PRIORITY_MAX_MINUTES) return { ok: false, problem: DurationProblem.TooLong };
  return { ok: true, minutes };
}

/** Minutos em `hh:mm` (`300` vira `05:00`). Só formata; quem confere os limites é `parseHoursMinutes`. */
export function formatHoursMinutes(totalMinutes: number): string {
  const whole = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(whole / MINUTES_PER_HOUR);
  const minutes = whole % MINUTES_PER_HOUR;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
