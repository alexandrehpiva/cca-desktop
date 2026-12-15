/** Diário de trocas (`swap-log --json`): uma lista de registros, sem segredos. Valores novos viram "desconhecido". */
import { z } from "zod";

export const SwapKind = { Swap: "swap", Undo: "undo", Restore: "restore" } as const;
export type SwapKind = (typeof SwapKind)[keyof typeof SwapKind];

export const SwapOutcome = {
  Running: "running",
  Committed: "committed",
  RolledBack: "rolled_back",
  RestoreFailed: "restore_failed",
  Refused: "refused",
  Noop: "noop",
  Restored: "restored",
} as const;
export type SwapOutcome = (typeof SwapOutcome)[keyof typeof SwapOutcome];

/** Quem pediu a troca, como o `cca` registra (`origin`); registros antigos não têm. */
export const SwapOrigin = {
  Scheduled: "scheduled",
  LimitHook: "limit-hook",
  ManualAuto: "manual-auto",
  ManualSwap: "manual-swap",
  Client: "client",
  Agent: "agent",
  App: "app",
  External: "external",
} as const;
export type SwapOrigin = (typeof SwapOrigin)[keyof typeof SwapOrigin];

export const swapRecordSchema = z.object({
  id: z.string().min(1),
  kind: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  startedAt: z.string().min(1),
  finishedAt: z.string().nullable(),
  outcome: z.string(),
  /** Frase em inglês do `cca`; nunca é interpretada nem mostrada. */
  reason: z.string().nullable(),
  failedStep: z.string().nullable(),
  origin: z.string().optional(),
  /** Código estável da decisão que causou a troca (`AUTO_REASON_CODES`); registros antigos não têm. */
  reasonCode: z.string().nullable().optional(),
  requestedBy: z.string().nullable().optional(),
});
export type SwapRecord = z.infer<typeof swapRecordSchema>;

export const swapLogSchema = z.array(swapRecordSchema);
