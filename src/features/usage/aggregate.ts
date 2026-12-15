/** Soma os grupos do cca por conta, modelo e dia, com o custo calculado pelo app. Nada é repartido por palpite. */
import type { UsageBucket, UsageReport } from "../../contracts/usage";
import { costOf, normalizeModelId, type Pricing } from "./pricing";

export interface Totals {
  readonly responses: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheWrite5mTokens: number;
  readonly cacheWrite1hTokens: number;
  readonly cacheReadTokens: number;
  readonly webSearchRequests: number;
  /** Custo só da parte que tem preço, em dólar. */
  readonly costUsd: number;
  /** Tokens de grupos sem preço: ficam fora do custo e aparecem à parte. */
  readonly unpricedTokens: number;
}

export interface Row {
  /** Conta, modelo ou dia; `null` na linha "sem conta". */
  readonly key: string | null;
  /** Só nas linhas de modelo: modo rápido. */
  readonly fast: boolean;
  readonly totals: Totals;
}

export interface UsageSummary {
  readonly total: Totals;
  readonly byAccount: readonly Row[];
  readonly byModel: readonly Row[];
  readonly byDay: readonly Row[];
  /** Modelos em uso sem preço (normalizados), sem repetir. */
  readonly unpricedModels: readonly string[];
}

export const tokensOf = (totals: Totals): number =>
  totals.inputTokens +
  totals.outputTokens +
  totals.cacheWrite5mTokens +
  totals.cacheWrite1hTokens +
  totals.cacheReadTokens;

const EMPTY: Totals = {
  responses: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
  cacheReadTokens: 0,
  webSearchRequests: 0,
  costUsd: 0,
  unpricedTokens: 0,
};

function add(totals: Totals, bucket: UsageBucket, cost: number | null): Totals {
  const bucketTokens =
    bucket.inputTokens +
    bucket.outputTokens +
    bucket.cacheWrite5mTokens +
    bucket.cacheWrite1hTokens +
    bucket.cacheReadTokens;
  return {
    responses: totals.responses + bucket.responses,
    inputTokens: totals.inputTokens + bucket.inputTokens,
    outputTokens: totals.outputTokens + bucket.outputTokens,
    cacheWrite5mTokens: totals.cacheWrite5mTokens + bucket.cacheWrite5mTokens,
    cacheWrite1hTokens: totals.cacheWrite1hTokens + bucket.cacheWrite1hTokens,
    cacheReadTokens: totals.cacheReadTokens + bucket.cacheReadTokens,
    webSearchRequests: totals.webSearchRequests + bucket.webSearchRequests,
    costUsd: totals.costUsd + (cost ?? 0),
    unpricedTokens: totals.unpricedTokens + (cost === null ? bucketTokens : 0),
  };
}

function group(
  buckets: readonly UsageBucket[],
  costs: readonly (number | null)[],
  keyOf: (bucket: UsageBucket) => string | null,
  fastOf: (bucket: UsageBucket) => boolean,
): Row[] {
  const rows = new Map<string, Row>();
  buckets.forEach((bucket, index) => {
    const key = keyOf(bucket);
    const fast = fastOf(bucket);
    const id = JSON.stringify([key, fast]);
    const previous = rows.get(id)?.totals ?? EMPTY;
    rows.set(id, { key, fast, totals: add(previous, bucket, costs[index] ?? null) });
  });
  return [...rows.values()];
}

/** Maior consumo primeiro; a linha "sem conta" por último. */
function byTokensDescending(rows: Row[]): Row[] {
  return rows.sort((a, b) => {
    if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
    return tokensOf(b.totals) - tokensOf(a.totals);
  });
}

export function summarize(report: UsageReport, pricing: Pricing): UsageSummary {
  const costs = report.buckets.map((bucket) => costOf(bucket, pricing));
  const buckets = report.buckets;
  const unpriced = new Set<string>();
  buckets.forEach((bucket, index) => {
    if (costs[index] === null) unpriced.add(normalizeModelId(bucket.model));
  });
  return {
    total: buckets.reduce((sum, bucket, index) => add(sum, bucket, costs[index] ?? null), EMPTY),
    byAccount: byTokensDescending(
      group(
        buckets,
        costs,
        (bucket) => bucket.accountId,
        () => false,
      ),
    ),
    byModel: byTokensDescending(
      group(
        buckets,
        costs,
        (bucket) => normalizeModelId(bucket.model),
        (bucket) => bucket.fast,
      ),
    ),
    byDay: group(
      buckets,
      costs,
      (bucket) => bucket.day,
      () => false,
    ).sort((a, b) => (a.key ?? "").localeCompare(b.key ?? "")),
    unpricedModels: [...unpriced].sort(),
  };
}
