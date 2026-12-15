/** Saúde do agendamento, do vigia e do roteador: `auto status`, `guard status` e `router status` (versão 1). */
import { z } from "zod";

const instant = z.string().min(1);

export const autoStatusSchema = z.object({
  version: z.literal(1),
  lastTickAt: instant.nullable(),
  sinceTickSeconds: z.number().nullable(),
  silentLimitSeconds: z.number(),
  silent: z.boolean(),
  nextCheckAt: instant.nullable(),
  lastMeasuredAt: instant.nullable(),
});
export type AutoStatus = z.infer<typeof autoStatusSchema>;

export const GuardVerdict = {
  Healthy: "healthy",
  Stopped: "stopped",
  Hung: "hung",
  NotMeasuring: "not-measuring",
} as const;

export const guardStatusSchema = z.object({
  version: z.literal(1),
  paused: z
    .object({
      at: instant,
      version: z.string().nullable(),
      reason: z.string(),
      detail: z.string(),
    })
    .nullable(),
  lastCheck: z.object({ at: instant, ok: z.boolean(), versions: z.array(z.string()) }).nullable(),
  watchdog: z
    .object({ at: instant, verdict: z.string(), restarts: z.number().optional() })
    .nullable()
    .optional(),
});
export type GuardStatus = z.infer<typeof guardStatusSchema>;

export const routerStatusSchema = z.object({
  version: z.literal(1),
  up: z.boolean(),
  port: z.number(),
  startedAt: instant.nullable(),
  scheduled: z.boolean(),
  installedInSettings: z.boolean(),
  settingsPointsToRouter: z.boolean(),
});
export type RouterStatus = z.infer<typeof routerStatusSchema>;

/** Nomes que o `capabilities` usa para as funções da troca automática explicada, dos modos e da prioridade. */
export const AUTO_EXPLAIN_FEATURE = "auto-explain";
export const WEEK_EXPIRY_FEATURE = "week-expiry";
export const AUTO_MODES_FEATURE = "auto-modes";
export const PRIORITY_FEATURE = "priority";
