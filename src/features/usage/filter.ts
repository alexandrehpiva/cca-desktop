/** Recorta o relatório para as contas escolhidas; as parcelas de atribuição são refeitas sobre o que sobrou. */
import type { UsageBucket, UsageReport } from "../../contracts/usage";
import { optionValue, passes } from "../account-filter";

const tokensOf = (bucket: UsageBucket) =>
  bucket.inputTokens +
  bucket.outputTokens +
  bucket.cacheWrite5mTokens +
  bucket.cacheWrite1hTokens +
  bucket.cacheReadTokens;

/** As contas que aparecem no relatório, sem repetir: ids em ordem e "sem conta" por último. */
export function accountValues(report: UsageReport): string[] {
  const values = [...new Set(report.buckets.map((bucket) => optionValue(bucket.accountId)))];
  return values
    .sort((a, b) => a.localeCompare(b))
    .sort((a, b) => Number(a.startsWith("\u0000")) - Number(b.startsWith("\u0000")));
}

function share(buckets: readonly UsageBucket[], total: number) {
  const tokens = buckets.reduce((sum, bucket) => sum + tokensOf(bucket), 0);
  return {
    responses: buckets.reduce((sum, bucket) => sum + bucket.responses, 0),
    tokens,
    percent: total === 0 ? 0 : Math.round((tokens / total) * 1000) / 10,
  };
}

/** Lista vazia ("todas"): o relatório como veio. */
export function filterReport(report: UsageReport, selection: readonly string[]): UsageReport {
  if (selection.length === 0) return report;
  const buckets = report.buckets.filter((bucket) => passes(selection, bucket.accountId));
  const total = buckets.reduce((sum, bucket) => sum + tokensOf(bucket), 0);
  const of = (attribution: UsageBucket["attribution"]) =>
    share(
      buckets.filter((bucket) => bucket.attribution === attribution),
      total,
    );
  return {
    ...report,
    buckets,
    attribution: { recorded: of("recorded"), timeline: of("timeline"), unknown: of("unknown") },
  };
}
