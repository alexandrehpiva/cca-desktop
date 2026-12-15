/** Tokens por conta: saída de `cca usage tokens --json`, versão 1 (G6 em docs/contract-cca.md). O custo é calculado pelo app. */
import { z } from "zod";

const count = z.number().int().nonnegative();

export const tokenTotalsSchema = z.object({
  inputTokens: count,
  outputTokens: count,
  cacheWrite5mTokens: count,
  cacheWrite1hTokens: count,
  cacheReadTokens: count,
  webSearchRequests: count,
});

export const Attribution = {
  /** Medida: a própria sessão registrou a conta (ou o arquivo é da pasta da conta). */
  Recorded: "recorded",
  /** Estimada: deduzida pelo horário, a partir do diário de trocas do cca. */
  Timeline: "timeline",
  Unknown: "unknown",
} as const;
export type Attribution = (typeof Attribution)[keyof typeof Attribution];

export const usageBucketSchema = tokenTotalsSchema.extend({
  day: z.iso.date(),
  accountId: z.string().nullable(),
  model: z.string(),
  fast: z.boolean(),
  /** Região de inferência pedida (`us`, `global`...); `null` quando a sessão não registrou. */
  inferenceGeo: z.string().nullable(),
  attribution: z.enum(Attribution),
  /** Respostas contadas uma só vez neste grupo. */
  responses: count,
});

export const attributionShareSchema = z.object({
  responses: count,
  tokens: count,
  /** Parcela dos tokens da janela, de 0 a 100 com uma casa. */
  percent: z.number().min(0).max(100),
});

export const usageScanSchema = z.object({
  filesTotal: count,
  filesRead: count,
  newResponses: count,
  duplicateResponses: count,
  skippedLines: count,
  /** `false`: o relatório veio só do cache, sem ler os arquivos de sessão. */
  refreshed: z.boolean(),
});

export const usageReportSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  from: z.iso.date(),
  to: z.iso.date(),
  /** Fuso em que os dias foram contados. */
  timeZone: z.string(),
  coveredSince: z.iso.date().nullable(),
  attribution: z.object({
    recorded: attributionShareSchema,
    timeline: attributionShareSchema,
    unknown: attributionShareSchema,
  }),
  scan: usageScanSchema,
  buckets: z.array(usageBucketSchema),
});

export type TokenTotals = z.infer<typeof tokenTotalsSchema>;
export type UsageBucket = z.infer<typeof usageBucketSchema>;
export type UsageReport = z.infer<typeof usageReportSchema>;
