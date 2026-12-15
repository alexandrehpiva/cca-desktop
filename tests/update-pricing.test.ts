import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import previous from "../pricing/prices.json" with { type: "json" };
import { type PriceTableFile, PricingError, planUpdate, writeSafely } from "../scripts/update-pricing.mjs";

const before = previous as unknown as PriceTableFile;

type Row = PriceTableFile["models"][number] & {
  name: string;
  cacheReadMultiplier?: number;
  fast?: { inputPerMTok: number; outputPerMTok: number };
};
const rowsOf = before.models as Row[];

const money = (value: number) => `$${value} / MTok`;

/** Página no formato da fonte, montada a partir da tabela atual; `edit` muda o que o teste precisa. */
function page(edit: (index: number) => Partial<{ input: number; output: number }> = () => ({})) {
  const rows = rowsOf.map((model, index) => {
    const changes = edit(index);
    const input = changes.input ?? model.inputPerMTok;
    const output = changes.output ?? model.outputPerMTok;
    const read = Number((input * (model.cacheReadMultiplier ?? 0.1)).toFixed(4));
    return `| ${model.name} | ${money(input)} | ${money(input * 1.25)} | ${money(input * 2)} | ${money(read)}<sup>1</sup> | ${money(output)} |`;
  });
  const fastRows = rowsOf
    .filter((model) => model.fast !== undefined)
    .map(
      (model) =>
        `| ${model.name} | $${model.fast?.inputPerMTok} USD / MTok | $${model.fast?.outputPerMTok} USD / MTok |`,
    );
  return [
    "## Model pricing",
    "",
    "| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |",
    "| :---- | :---- | :---- | :---- | :---- | :---- |",
    ...rows,
    "| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |",
    "| Claude Mythos 5.2 ([limited availability](https://example.com)) | $8 / MTok | $10 / MTok | $16 / MTok | $0.20 / MTok | $40 / MTok |",
    "",
    "## Cloud platform pricing",
    "",
    "### Fast mode pricing",
    "",
    "| Model | Input | Output |",
    "| ----- | ----- | ----- |",
    ...fastRows,
    "",
  ].join("\n");
}

const only = (target: number, changes: Partial<{ input: number; output: number }>) => (index: number) =>
  index === target ? changes : {};

describe("pricing update routine (AC-22)", () => {
  it("given the page with the same prices, when planned, then nothing changes except the date the table was read", () => {
    const { changed, table } = planUpdate(before, page(), "2027-01-20");

    expect(changed).toBe(false);
    expect(table.version).toBe(before.version);
    expect(table.retrievedAt).toBe("2027-01-20");
    expect(table.models).toEqual(before.models);
  });

  it("given a price that moved within the limits, when planned, then the table gets a new version with the new price", () => {
    const { changed, table } = planUpdate(before, page(only(0, { input: 9, output: 45 })), "2027-01-20");

    expect(changed).toBe(true);
    expect(table.version).toBe("2027-01-20");
    expect(table.models[0]?.inputPerMTok).toBe(9);
  });

  it("given a second change on the same day, when planned, then the version gets a counter", () => {
    const first = planUpdate(before, page(only(0, { input: 9, output: 45 })), "2027-01-20").table;

    const second = planUpdate(first, page(only(0, { input: 9.5, output: 45 })), "2027-01-20");

    expect(second.table.version).toBe("2027-01-20.1");
  });

  it("given a price that more than doubled, when planned, then it is refused and nothing is built", () => {
    expect(() => planUpdate(before, page(only(3, { input: 40, output: 200 })), "2027-01-20")).toThrow(
      /beyond the allowed change/,
    );
  });

  it("given a price that fell below half, when planned, then it is refused", () => {
    expect(() => planUpdate(before, page(only(3, { input: 1, output: 5 })), "2027-01-20")).toThrow(
      PricingError,
    );
  });

  it("given a page where the cache multiplier is not the known one, when planned, then the format change is refused", () => {
    const broken = page().replace("$5 / MTok | $8 / MTok", "$6 / MTok | $8 / MTok");

    expect(() => planUpdate(before, broken, "2027-01-20")).toThrow(/cache write/);
  });

  it("given a page without the pricing table, when planned, then it fails saying the format changed", () => {
    expect(() => planUpdate(before, "# Pricing\n\nNothing here.", "2027-01-20")).toThrow(/format changed/);
  });

  it("given a page where a known model is gone, when planned, then it is refused", () => {
    const missing = page().replace(/^\| Claude Opus 4 \|.*\n/m, "");

    expect(() => planUpdate(before, missing, "2027-01-20")).toThrow(/claude-opus-4 disappeared/);
  });

  it("given a page with a price that is not in dollars per million tokens, when planned, then the row is refused", () => {
    const broken = page().replace("$4 / MTok", "4 dollars");

    expect(() => planUpdate(before, broken, "2027-01-20")).toThrow(/format changed/);
  });

  it("given models with a price by prompt size or limited access, when planned, then they stay out of the table", () => {
    const { table } = planUpdate(before, page(), "2027-01-20");

    expect(table.models.some((model) => model.id.includes("haiku-5-5") || model.id.includes("mythos"))).toBe(
      false,
    );
  });
});

describe("writing the table safely", () => {
  it("given a table that cannot be written, when saved, then the previous file is back and no leftovers remain", () => {
    const dir = mkdtempSync(join(tmpdir(), "pricing-"));
    const path = join(dir, "prices.json");
    writeFileSync(path, '{"version":"old"}\n');

    expect(() => writeSafely(path, { broken: 1n })).toThrow();

    expect(readFileSync(path, "utf8")).toBe('{"version":"old"}\n');
    expect(readdirSync(dir)).toEqual(["prices.json"]);
  });

  it("given a valid table, when saved, then the file has it and no leftovers remain", () => {
    const dir = mkdtempSync(join(tmpdir(), "pricing-"));
    const path = join(dir, "prices.json");
    writeFileSync(path, "{}\n");

    writeSafely(path, { version: "new" });

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ version: "new" });
    expect(readdirSync(dir)).toEqual(["prices.json"]);
  });
});
