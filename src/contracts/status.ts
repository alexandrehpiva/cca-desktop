/** Formato de `cca status --json`, versão 1. Campos novos são ignorados; nomes e tipos destes não mudam. */
import { z } from "zod";

export const AccountClass = { Work: "work", Personal: "personal" } as const;
export type AccountClass = (typeof AccountClass)[keyof typeof AccountClass];

export const AccountState = {
  Available: "available",
  Blocked: "blocked",
  Unmeasured: "unmeasured",
  NoLogin: "no-login",
  IdentityMismatch: "identity-mismatch",
} as const;
export type AccountState = (typeof AccountState)[keyof typeof AccountState];

const instant = z.string().min(1);
const percent = z.number().nullable();

/** A sobra efetiva que o cca calcula para guiar a troca automática (campo novo; versões antigas não trazem). */
export const effectiveSlackSchema = z.object({
  percent: z.number(),
  points: z.number().optional(),
  bottleneck: z.string().optional(),
});

export const usageSchema = z.object({
  measured: z.boolean(),
  measuredAt: instant,
  fiveHourPercent: percent,
  fiveHourResetsAt: instant.nullable(),
  weeklyPercent: percent,
  weeklyResetsAt: instant.nullable(),
  blocked: z.boolean(),
  blockedUntil: instant.nullable(),
  headroomPercent: percent,
  /** Ausente em `cca` antigo; `null` quando a conta não tem medida. */
  effectiveSlack: effectiveSlackSchema.nullable().optional(),
});

export const accountStatusSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  class: z.enum(AccountClass),
  orgName: z.string().nullable(),
  emailMasked: z.string().nullable(),
  accountHash: z.string().nullable(),
  sameRealAccountAs: z.array(z.string()),
  state: z.enum(AccountState),
  inSlot: z.boolean(),
  blockedReason: z.string().nullable(),
  usage: usageSchema,
  /** `cca` com os modos automáticos informa sempre; versões antigas não trazem o campo. */
  excludedFromAuto: z.boolean().optional(),
});

export const statusReportSchema = z.object({
  version: z.literal(1),
  generatedAt: instant,
  live: z.boolean(),
  accounts: z.array(accountStatusSchema),
  slot: z
    .object({
      activeAccountId: z.string().nullable(),
      changedAt: instant.nullable(),
    })
    .nullable(),
});

export type AccountUsage = z.infer<typeof usageSchema>;
export type AccountStatus = z.infer<typeof accountStatusSchema>;
export type StatusReport = z.infer<typeof statusReportSchema>;
