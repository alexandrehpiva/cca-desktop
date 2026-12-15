import { describe, expect, it } from "vitest";
import usageFixture from "../contracts/fixtures/usage.v1.json" with { type: "json" };
import rawTable from "../pricing/prices.json" with { type: "json" };
import type { UsageBucket } from "../src/contracts/usage";
import { usageReportSchema } from "../src/contracts/usage";
import { summarize } from "../src/features/usage/aggregate";
import {
  bundledPriceTable,
  costOf,
  normalizeModelId,
  type Pricing,
  priceTableSchema,
  priceWarning,
  STALE_AFTER_DAYS,
} from "../src/features/usage/pricing";

const MILLION = 1_000_000;
const pricing: Pricing = { table: bundledPriceTable, overrides: {} };

function bucket(changes: Partial<UsageBucket> = {}): UsageBucket {
  return {
    day: "2026-12-10",
    accountId: "work-a",
    model: "claude-opus-5-5",
    fast: false,
    inferenceGeo: null,
    attribution: "recorded",
    responses: 1,
    inputTokens: MILLION,
    outputTokens: MILLION,
    cacheWrite5mTokens: MILLION,
    cacheWrite1hTokens: MILLION,
    cacheReadTokens: MILLION,
    webSearchRequests: 0,
    ...changes,
  };
}

describe("price table", () => {
  it("given the table that ships with the app, when validated, then it has a source with the access date and the model prices", () => {
    const table = priceTableSchema.parse(rawTable);

    expect(
      table.sources.every((source) => source.url.startsWith("https://") && source.accessedAt !== ""),
    ).toBe(true);
    expect(table.models.find((model) => model.id === "claude-opus-5-5")?.inputPerMTok).toBe(4);
  });

  it("given a table with a price of zero, when validated, then it is rejected", () => {
    const broken = structuredClone(rawTable);
    broken.models[0] = { ...broken.models[0], inputPerMTok: 0 } as (typeof broken.models)[number];

    expect(priceTableSchema.safeParse(broken).success).toBe(false);
  });
});

describe("cost at list price", () => {
  it("given one million tokens of each kind on a model, when costed, then each kind uses its own multiplier", () => {
    // 4 entrada + 20 saída + 5 (1,25x) escrita de 5 min + 8 (2x) escrita de 1 h + 0,20 (0,05x) leitura.
    expect(costOf(bucket(), pricing)).toBeCloseTo(37.2, 6);
  });

  it("given a response in the US region on a model that supports it, when costed, then the 1.1x multiplier applies", () => {
    expect(costOf(bucket({ inferenceGeo: "us" }), pricing)).toBeCloseTo(37.2 * 1.1, 6);
  });

  it("given the US region on a model that does not support it, when costed, then the price stays the standard one", () => {
    const older = bucket({ model: "claude-opus-4-5-20251101", inferenceGeo: "us" });

    // 5 + 25 + 6,25 + 10 + 0,5 (0,1x)
    expect(costOf(older, pricing)).toBeCloseTo(46.75, 6);
  });

  it("given fast mode on a model with a fast price, when costed, then the fast price is the base of the cache kinds too", () => {
    // 8 + 40 + 10 + 16 + 0,4
    expect(costOf(bucket({ fast: true }), pricing)).toBeCloseTo(74.4, 6);
  });

  it("given fast mode on a model without a fast price, when costed, then there is no price and nothing is guessed", () => {
    expect(costOf(bucket({ model: "claude-sonnet-5-5", fast: true }), pricing)).toBeNull();
  });

  it("given a model the table does not know, when costed, then there is no price", () => {
    expect(costOf(bucket({ model: "claude-future-model-9" }), pricing)).toBeNull();
  });

  it("given web searches, when costed, then they are charged per thousand on top of the tokens", () => {
    const withSearches = bucket({
      webSearchRequests: 100,
      inputTokens: 0,
      outputTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
      cacheReadTokens: 0,
    });

    expect(costOf(withSearches, pricing)).toBeCloseTo(1, 6);
  });

  it("given a price of the person for a model, when costed, then it replaces the table for the normal speed only", () => {
    const own: Pricing = {
      table: bundledPriceTable,
      overrides: { "claude-opus-5-5": { inputPerMTok: 1, outputPerMTok: 2 } },
    };

    // 1 + 2 + 1,25 + 2 + 0,05 (a leitura mantém o múltiplo do modelo)
    expect(costOf(bucket(), own)).toBeCloseTo(6.3, 6);
    expect(costOf(bucket({ fast: true }), own)).toBeCloseTo(74.4, 6);
  });

  it("given model names as Claude Code writes them, when normalized, then date and context suffixes go away", () => {
    expect(normalizeModelId("claude-opus-4-5-20251101")).toBe("claude-opus-4-5");
    expect(normalizeModelId("Claude-Sonnet-4-6[1m]")).toBe("claude-sonnet-4-6");
    expect(normalizeModelId("claude-opus-4-20250514")).toBe("claude-opus-4");
  });
});

describe("summary by account, model and day (AC-18, AC-20)", () => {
  const report = usageReportSchema.parse(usageFixture);
  const summary = summarize(report, pricing);

  it("given the report, when summarized, then every token kind is kept apart and the totals add up", () => {
    const input = report.buckets.reduce((sum, row) => sum + row.inputTokens, 0);
    const read = report.buckets.reduce((sum, row) => sum + row.cacheReadTokens, 0);

    expect(summary.total.inputTokens).toBe(input);
    expect(summary.total.cacheReadTokens).toBe(read);
    expect(summary.byAccount.reduce((sum, row) => sum + row.totals.inputTokens, 0)).toBe(input);
    expect(summary.byDay.reduce((sum, row) => sum + row.totals.cacheReadTokens, 0)).toBe(read);
  });

  it("given consumption with no account, when summarized, then it is its own row, last, and never split among accounts", () => {
    const last = summary.byAccount.at(-1);

    expect(last?.key).toBeNull();
    expect(summary.byAccount.filter((row) => row.key === null)).toHaveLength(1);
    const noAccountInput = report.buckets
      .filter((row) => row.accountId === null)
      .reduce((sum, row) => sum + row.inputTokens, 0);
    expect(last?.totals.inputTokens).toBe(noAccountInput);
  });

  it("given a model without a price, when summarized, then its tokens are apart and out of the cost", () => {
    expect(summary.unpricedModels).toEqual(["claude-future-model-9"]);
    const row = summary.byModel.find((candidate) => candidate.key === "claude-future-model-9");
    expect(row?.totals.costUsd).toBe(0);
    expect(row?.totals.unpricedTokens).toBeGreaterThan(0);
    expect(summary.total.unpricedTokens).toBe(row?.totals.unpricedTokens);
  });

  it("given fast and normal use of one model, when summarized, then they are two model rows", () => {
    const rows = summary.byModel.filter((candidate) => candidate.key === "claude-opus-5-5");

    expect(rows.map((row) => row.fast).sort()).toEqual([false, true]);
  });
});

describe("price table ages (AC-22)", () => {
  const table = { ...bundledPriceTable, retrievedAt: "2026-10-01" };

  it("given a table of exactly 45 days, when checked, then there is no warning", () => {
    expect(priceWarning(table, "2026-11-15", [])).toBeNull();
  });

  it("given a table older than 45 days, when checked, then the warning carries its age", () => {
    expect(STALE_AFTER_DAYS).toBe(45);
    expect(priceWarning(table, "2026-11-16", [])).toEqual({ ageDays: 46, missingModels: [] });
  });

  it("given a fresh table and a model in use without a price, when checked, then the warning names the model", () => {
    expect(priceWarning(table, "2026-10-02", ["claude-future-model-9"])).toEqual({
      ageDays: null,
      missingModels: ["claude-future-model-9"],
    });
  });
});
