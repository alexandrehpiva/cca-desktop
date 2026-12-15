/** Tabela de preços de tabela da API (pricing/prices.json), sobreposições da pessoa e a conta do custo. */
import { z } from "zod";
import rawTable from "../../../pricing/prices.json" with { type: "json" };
import type { UsageBucket } from "../../contracts/usage";

const MILLION = 1_000_000;
const THOUSAND = 1_000;
const MS_PER_DAY = 86_400_000;

/** Depois disso o app avisa que a tabela envelheceu (AC-22). */
export const STALE_AFTER_DAYS = 45;

const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

/** Por que um modelo não tem preço único na tabela: o app mostra o texto certo, no idioma da pessoa. */
export const UnpricedKind = { PromptSize: "prompt-size", Unconfirmed: "unconfirmed" } as const;
export type UnpricedKind = (typeof UnpricedKind)[keyof typeof UnpricedKind];

const modelPriceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  inputPerMTok: positive,
  outputPerMTok: positive,
  /** Quando a leitura de cache não custa o múltiplo padrão do preço de entrada. */
  cacheReadMultiplier: positive.optional(),
  fast: z.object({ inputPerMTok: positive, outputPerMTok: positive }).optional(),
  /** O modelo aceita a região só EUA, que custa mais. */
  usInference: z.boolean(),
});

export const priceTableSchema = z.object({
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/),
  retrievedAt: z.iso.date(),
  currency: z.literal("USD"),
  sources: z.array(z.object({ url: z.url(), accessedAt: z.iso.date(), covers: z.string() })).min(1),
  multipliers: z.object({
    cacheWrite5m: positive,
    cacheWrite1h: positive,
    cacheRead: positive,
    usInference: positive,
  }),
  webSearchPerThousandRequests: z.number().nonnegative(),
  models: z.array(modelPriceSchema).min(1),
  unpriced: z.array(
    z.object({ model: z.string(), reason: z.string(), kind: z.enum(Object.values(UnpricedKind)).optional() }),
  ),
});
export type PriceTable = z.infer<typeof priceTableSchema>;
export type ModelPrice = z.infer<typeof modelPriceSchema>;

/** A tabela que vai junto do app. Se o arquivo estiver fora do formato, o app nem sobe: melhor que preço errado. */
export const bundledPriceTable: PriceTable = priceTableSchema.parse(rawTable);

/** Preço que a pessoa escolheu para um modelo; vale só no modo normal e só neste computador. */
export const priceOverrideSchema = z.object({ inputPerMTok: nonNegative, outputPerMTok: nonNegative });
export type PriceOverride = z.infer<typeof priceOverrideSchema>;
export type PriceOverrides = Readonly<Record<string, PriceOverride>>;

/** Nome do modelo sem sufixo de contexto (`[1m]`) e sem data (`-20251101`), para achar a linha da tabela. */
export function normalizeModelId(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, "")
    .replace(/-\d{8}$/, "");
}

export interface Rates {
  readonly input: number;
  readonly output: number;
  readonly cacheWrite5m: number;
  readonly cacheWrite1h: number;
  readonly cacheRead: number;
  /** Multiplicador da região só EUA (1 quando não vale). */
  readonly usMultiplier: number;
}

export interface Pricing {
  readonly table: PriceTable;
  readonly overrides: PriceOverrides;
}

/** Preços em dólar por milhão de tokens, ou `null` quando não há preço: nunca um valor por palpite. */
export function ratesFor(pricing: Pricing, model: string, fast: boolean): Rates | null {
  const id = normalizeModelId(model);
  const entry = pricing.table.models.find((candidate) => candidate.id === id);
  const override = pricing.overrides[id];
  let input: number;
  let output: number;
  if (fast) {
    // O modo rápido tem preço próprio; sem ele na tabela, não há como calcular.
    if (entry?.fast === undefined) return null;
    input = entry.fast.inputPerMTok;
    output = entry.fast.outputPerMTok;
  } else if (override !== undefined) {
    input = override.inputPerMTok;
    output = override.outputPerMTok;
  } else if (entry !== undefined) {
    input = entry.inputPerMTok;
    output = entry.outputPerMTok;
  } else {
    return null;
  }
  const { multipliers } = pricing.table;
  return {
    input,
    output,
    cacheWrite5m: input * multipliers.cacheWrite5m,
    cacheWrite1h: input * multipliers.cacheWrite1h,
    cacheRead: input * (entry?.cacheReadMultiplier ?? multipliers.cacheRead),
    usMultiplier: entry?.usInference === true ? multipliers.usInference : 1,
  };
}

/** Custo em dólar de um grupo de tokens; `null` quando o modelo não tem preço. */
export function costOf(bucket: UsageBucket, pricing: Pricing): number | null {
  const rates = ratesFor(pricing, bucket.model, bucket.fast);
  if (rates === null) return null;
  const tokens =
    (bucket.inputTokens * rates.input +
      bucket.outputTokens * rates.output +
      bucket.cacheWrite5mTokens * rates.cacheWrite5m +
      bucket.cacheWrite1hTokens * rates.cacheWrite1h +
      bucket.cacheReadTokens * rates.cacheRead) /
    MILLION;
  const usMultiplier = bucket.inferenceGeo === "us" ? rates.usMultiplier : 1;
  const searches = (bucket.webSearchRequests * pricing.table.webSearchPerThousandRequests) / THOUSAND;
  return tokens * usMultiplier + searches;
}

function dayNumber(day: string): number {
  return Date.parse(`${day}T00:00:00.000Z`) / MS_PER_DAY;
}

export function daysBetween(from: string, to: string): number {
  return Math.round(dayNumber(to) - dayNumber(from));
}

export interface PriceWarning {
  /** Idade da tabela em dias, quando passou do limite. */
  readonly ageDays: number | null;
  /** Modelos em uso que a tabela não cobre (nomes como o Claude Code os grava). */
  readonly missingModels: readonly string[];
}

/** Avisa quando a tabela passou de 45 dias ou falta preço de um modelo em uso (AC-22). `null`: nada a avisar. */
export function priceWarning(
  table: PriceTable,
  today: string,
  missingModels: readonly string[],
): PriceWarning | null {
  const age = daysBetween(table.retrievedAt, today);
  const ageDays = age > STALE_AFTER_DAYS ? age : null;
  if (ageDays === null && missingModels.length === 0) return null;
  return { ageDays, missingModels };
}
