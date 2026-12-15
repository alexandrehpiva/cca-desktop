/**
 * Troca automática explicada: o histórico de decisões (`cca auto decisions`), os campos novos de `cca auto status`
 * e a simulação ao vivo (`cca auto simulate`). Versão 1. Campos que o app não conhece são ignorados, e um código
 * novo (motivo, recusa, aviso) continua sendo lido: a tela cai num texto genérico (`reasonOrFallback`).
 */
import { z } from "zod";
import { settingValueSchema } from "./ccaSettings";
import { autoStatusSchema } from "./health";
import { priorityStatusSchema } from "./priority";

const instant = z.string().min(1);

/** O que a regra decidiu. O histórico usa `undecided`; a simulação ao vivo usa `wait`. */
export const AutoAction = { Keep: "keep", Swap: "swap", Wait: "wait", Undecided: "undecided" } as const;
export type AutoAction = (typeof AutoAction)[keyof typeof AutoAction];

/** Modos que `auto status` informa. `priority` vale enquanto há uma prioridade; depois `notify-only`; depois o modo base. */
export const AutoMode = {
  Default: "default",
  Balance: "balance",
  NotifyOnly: "notify-only",
  Priority: "priority",
} as const;
export type AutoMode = (typeof AutoMode)[keyof typeof AutoMode];

/** Valores da chave `autoMode` (o modo base que a pessoa escolhe). */
export const BaseAutoMode = { Default: "default", Balance: "balance" } as const;
export type BaseAutoMode = (typeof BaseAutoMode)[keyof typeof BaseAutoMode];

/** Todos os códigos de motivo do contrato. Um código nunca é renomeado nem removido pelo cca. */
export const AUTO_REASON_CODES = [
  "no-active-account",
  "active-not-measured",
  "exit-unmeasured",
  "active-within-limit",
  "active-reserved",
  "min-interval",
  "exit-threshold",
  "exit-blocked",
  "exit-ceiling",
  "exit-projected",
  "return-preferred",
  "no-candidate",
  "no-lighter",
  "stay-near-reset",
  "burn-expiring",
  "all-spent",
  "harvest-expiring",
  "harvest-return",
  "guard-paused",
  "balance-spread",
  "priority-hold",
  "priority-enter",
  "priority-return",
  "priority-ended",
  "priority-blocked-by-folder",
  "manual-swap-respected",
] as const;
export type AutoReasonCode = (typeof AUTO_REASON_CODES)[number];

/** Código de motivo que este app não conhece: a tela mostra a frase do cca ou um texto genérico. */
export const UNKNOWN_REASON = "unknown";
export type ReasonOrFallback = AutoReasonCode | typeof UNKNOWN_REASON;

const KNOWN_REASONS: ReadonlySet<string> = new Set(AUTO_REASON_CODES);

export function isKnownReason(code: string): code is AutoReasonCode {
  return KNOWN_REASONS.has(code);
}

/** O código conhecido, ou `unknown` (a tela escolhe o texto genérico). Nunca lança. */
export function reasonOrFallback(code: string | null | undefined): ReasonOrFallback {
  return code !== null && code !== undefined && isKnownReason(code) ? code : UNKNOWN_REASON;
}

/** Por que uma conta não foi escolhida como destino. `blocked` pode vir seguido do instante (`blocked-until <ISO>`). */
export const REJECTION_CODES = [
  "not-in-vault",
  "identity-mismatch",
  "same-real-account",
  "folders-unknown",
  "folder-policy",
  "reserved",
  "not-measured",
  "blocked",
  "vault-obsolete",
  "below-min-slack",
  "five-hour-window-above-threshold",
  "week-window-above-threshold",
  "projected-short-runway",
  "lower-ranked",
  "excluded-by-owner",
] as const;
export type RejectionCode = (typeof REJECTION_CODES)[number];

const KNOWN_REJECTIONS: ReadonlySet<string> = new Set(REJECTION_CODES);
const BLOCKED_UNTIL_PREFIX = "blocked-until";

/** O código de recusa conhecido, ou `unknown`. `blocked-until <instante>` conta como `blocked`. */
export function rejectionOrFallback(code: string): RejectionCode | typeof UNKNOWN_REASON {
  if (KNOWN_REJECTIONS.has(code)) return code as RejectionCode;
  return code === BLOCKED_UNTIL_PREFIX || code.startsWith(`${BLOCKED_UNTIL_PREFIX} `)
    ? "blocked"
    : UNKNOWN_REASON;
}

/** Códigos de aviso de `auto status` (`notices`). */
export const AutoNoticeCode = {
  WeekWindowMigrated: "week-window-migrated",
  WeekWindowInvalid: "week-window-invalid",
  /** A troca automática vem ligada porque não há arquivo de configuração (função `auto-default-on`). */
  AutoDefaultOn: "auto-default-on",
} as const;
export type AutoNoticeCode = (typeof AutoNoticeCode)[keyof typeof AutoNoticeCode];

export const rejectionSchema = z.object({
  accountId: z.string().min(1),
  reason: z.string(),
});
export type Rejection = z.infer<typeof rejectionSchema>;

/** Uma linha do histórico (`cca auto decisions`), da mais nova para a mais antiga. */
export const decisionEntrySchema = z.object({
  at: instant,
  action: z.string(),
  reason: z.string(),
  from: z.string().nullish(),
  to: z.string().nullish(),
  applied: z.boolean().optional(),
  unattended: z.boolean().optional(),
  /** Ausente nos eventos gravados por versões antigas do cca. */
  origin: z.string().optional(),
  worstPercent: z.number().nullish(),
  /** Frase em inglês do cca; nunca é interpretada. */
  message: z.string().optional(),
  rejected: z.array(rejectionSchema).optional(),
});
export type DecisionEntry = z.infer<typeof decisionEntrySchema>;

export const decisionsReportSchema = z.object({
  version: z.literal(1),
  decisions: z.array(decisionEntrySchema),
});
export type DecisionsReport = z.infer<typeof decisionsReportSchema>;

/** `lastDecision` de `auto status`. */
export const lastDecisionSchema = z.object({
  at: instant,
  action: z.string(),
  reason: z.string(),
  from: z.string().nullish(),
  to: z.string().nullish(),
  message: z.string().optional(),
  rejected: z.array(rejectionSchema).optional(),
});
export type LastDecision = z.infer<typeof lastDecisionSchema>;

export const weekExpirySchema = z.object({
  enabled: z.boolean(),
  harvestWeekHours: z.number(),
  nearResetWeekHours: z.number(),
});
export type WeekExpiry = z.infer<typeof weekExpirySchema>;

export const autoNoticeSchema = z.object({
  code: z.string(),
  at: instant,
  message: z.string().optional(),
});
export type AutoNotice = z.infer<typeof autoNoticeSchema>;

/**
 * `cca auto status --json`: os campos de sempre (saúde do agendamento) mais os que a função `auto-explain` traz.
 * Os novos são opcionais: um cca sem a função não os manda.
 */
export const autoStatusExtendedSchema = autoStatusSchema.extend({
  mode: z.string().optional(),
  lastDecision: lastDecisionSchema.nullish(),
  weekExpiry: weekExpirySchema.optional(),
  priority: priorityStatusSchema.shape.priority.optional(),
  notices: z.array(autoNoticeSchema).optional(),
});
export type AutoStatusExtended = z.infer<typeof autoStatusExtendedSchema>;

const worstUsageSchema = z.object({ percent: z.number(), window: z.string() });

const runwaySchema = z.object({
  minutes: z.number().nullable(),
  window: z.string().nullable(),
  loadPerMinute: z.number().optional(),
  ratio: z.number().optional(),
  source: z.string().optional(),
  loadSource: z.string().optional(),
});

/** Destino candidato, na ordem em que a regra o prefere. */
export const rankingEntrySchema = z.object({
  accountId: z.string().min(1),
  class: z.string().optional(),
  worst: worstUsageSchema,
  slackPercent: z.number(),
  effectivePoints: z.number().optional(),
  slackExpiresAt: instant.nullish(),
  /** `harvest`, `below-threshold` ou `above-threshold`. */
  tier: z.string(),
  runway: runwaySchema.nullish(),
});
export type RankingEntry = z.infer<typeof rankingEntrySchema>;

/** Plano de saída da conta em uso: quando ela deixa o slot e por quê. */
export const exitPlanSchema = z.object({
  limitingWindow: z.string(),
  resetAt: instant.nullish(),
  nearReset: z.boolean(),
  exitAtPercent: z.number(),
  projectedPercent: z.number().nullish(),
  projectionExceeds: z.boolean().optional(),
  ratePerMinute: z.number().nullish(),
  minutesToLimit: z.number().nullish(),
  ceilingPercent: z.number().optional(),
  lookaheadMinutes: z.number().optional(),
  reachesExitBeforeNextCheck: z.boolean().optional(),
});
export type ExitPlan = z.infer<typeof exitPlanSchema>;

export const simulatedDecisionSchema = z.object({
  action: z.string(),
  reason: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  fromWorst: worstUsageSchema.nullish(),
  toWorst: worstUsageSchema.nullish(),
  message: z.string(),
  rejected: z.array(rejectionSchema),
  /** Em `wait`: quando a primeira conta volta a ficar abaixo do limiar; `null` = não se sabe. */
  comebackAt: instant.nullish(),
  comebackAccountId: z.string().nullish(),
  plan: exitPlanSchema.nullish(),
  ranking: z.array(rankingEntrySchema),
  toRunway: runwaySchema.nullish(),
  followUpSoon: z.boolean().optional(),
});
export type SimulatedDecision = z.infer<typeof simulatedDecisionSchema>;

export const measurementAgeSchema = z.object({
  accountId: z.string().min(1),
  measuredAt: instant.nullable(),
  ageMinutes: z.number().nullable(),
});

/**
 * `cca auto simulate --json` com o estado de verdade (sem cenário): o que a regra faria agora, sem medir de novo.
 * Com `--with`, `with` repete os valores usados.
 */
export const simulationReportSchema = z.object({
  version: z.literal(1),
  simulated: z.boolean(),
  at: instant,
  configFound: z.boolean(),
  decision: simulatedDecisionSchema,
  measurements: z.array(measurementAgeSchema),
  with: z.record(z.string(), settingValueSchema).optional(),
});
export type SimulationReport = z.infer<typeof simulationReportSchema>;

/** O que a tela pede ao simular com ajustes ainda não salvos (`--with chave=valor`). */
export type SimulationOverrides = Readonly<Record<string, string | number | boolean>>;

export const DECISIONS_DEFAULT_LIMIT = 20;
export const DECISIONS_MAX_LIMIT = 200;
