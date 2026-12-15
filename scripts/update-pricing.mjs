#!/usr/bin/env node
// Atualiza pricing/prices.json a partir da página oficial de preços da Anthropic.
//
// Uso: node scripts/update-pricing.mjs [--dry-run] [--from-file <página.md>] [--today AAAA-MM-DD]
//
// Segurança da rotina:
//  - lê a tabela "Model pricing" e a de modo rápido; se o formato mudou (linha que não bate, múltiplo de cache
//    diferente do esperado, poucas linhas), falha sem escrever nada;
//  - recusa variação de preço fora dos limites (metade a o dobro do valor anterior) e modelo que some;
//  - escreve num arquivo temporário, confere o resultado e só então troca; se a conferência falhar, restaura a
//    versão anterior. Em qualquer falha o arquivo continua como estava e o código de saída é 1.
// Modelo novo entra com o identificador derivado do nome (Claude Opus 5.5 -> claude-opus-5-5). Modelos de
// `unpriced` (preço por tamanho do prompt, acesso limitado) são ignorados de propósito.
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE_URL = "https://platform.claude.com/docs/en/about-claude/pricing";
const FETCH_URL = `${SOURCE_URL}.md`;
export const MAX_RATIO = 2;
export const MIN_RATIO = 0.5;
const MIN_ROWS = 8;
const EPSILON = 1e-9;
const US_MIN_VERSION = [4, 6];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TABLE_PATH = join(root, "pricing", "prices.json");

export class PricingError extends Error {}

const money = (text) => {
  const match = /^\$\s*([\d.,]+)\s*(?:USD\s*)?\/\s*MTok/i.exec(text.trim());
  if (match === null) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? value : null;
};

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

const slug = (name) => name.toLowerCase().replace(/\s+/g, "-").replace(/\./g, "-");

/** Nome sem links, parênteses e notas: "Claude Opus 4.1 ([retired...](url))" -> "Claude Opus 4.1". */
function cleanName(text) {
  return text
    .replace(/\(.*$/, "")
    .replace(/<[^>]*>/g, "")
    .trim();
}

function section(markdown, heading) {
  const start = markdown.search(new RegExp(`^#{2,3} ${heading}\\s*$`, "m"));
  if (start === -1) throw new PricingError(`section "${heading}" not found: the page format changed`);
  const rest = markdown.slice(start).split("\n").slice(1);
  const end = rest.findIndex((line) => /^#{2,3} /.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim().startsWith("|"));
}

/** Lê a tabela de modelos: devolve `{id, name, input, write5m, write1h, read, output}` por linha de preço único. */
export function parseModelTable(markdown, skipIds = []) {
  const rows = [];
  for (const line of section(markdown, "Model pricing")) {
    const parts = cells(line);
    if (parts.length !== 6 || /^:?-+/.test(parts[0]) || parts[0] === "Model") continue;
    if (/for prompts/i.test(parts[0])) continue;
    const name = cleanName(parts[0]);
    const id = slug(name);
    if (skipIds.includes(id)) continue;
    const [input, write5m, write1h, read, output] = parts.slice(1).map(money);
    if ([input, write5m, write1h, read, output].some((value) => value === null)) {
      throw new PricingError(`row "${name}" has a price that is not "$ N / MTok": the page format changed`);
    }
    rows.push({ id, name, input, write5m, write1h, read, output });
  }
  return rows;
}

export function parseFastTable(markdown) {
  const fast = new Map();
  for (const line of section(markdown, "Fast mode pricing")) {
    const parts = cells(line);
    if (parts.length !== 3 || parts[0] === "Model" || /^:?-+/.test(parts[0])) continue;
    const input = money(parts[1]);
    const output = money(parts[2]);
    if (input === null || output === null)
      throw new PricingError(`fast mode row "${parts[0]}" is not readable`);
    fast.set(slug(cleanName(parts[0])), { inputPerMTok: input, outputPerMTok: output });
  }
  return fast;
}

function versionOf(name) {
  const match = /(\d+)(?:\.(\d+))?\s*$/.exec(name);
  return match === null ? [0, 0] : [Number(match[1]), Number(match[2] ?? 0)];
}

const atLeast = ([major, minor], [wantMajor, wantMinor]) =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

/** Monta a nova tabela a partir da anterior e do que foi lido. Falha se a leitura contradiz os múltiplos conhecidos. */
export function buildTable(previous, rows, fast, today) {
  const { multipliers } = previous;
  const previousById = new Map(previous.models.map((model) => [model.id, model]));
  const models = rows.map((row) => {
    if (Math.abs(row.write5m - row.input * multipliers.cacheWrite5m) > EPSILON * 100) {
      throw new PricingError(
        `${row.name}: the 5 minute cache write is not ${multipliers.cacheWrite5m}x the input price`,
      );
    }
    if (Math.abs(row.write1h - row.input * multipliers.cacheWrite1h) > EPSILON * 100) {
      throw new PricingError(
        `${row.name}: the 1 hour cache write is not ${multipliers.cacheWrite1h}x the input price`,
      );
    }
    const readMultiplier = Math.round((row.read / row.input) * 10_000) / 10_000;
    const known = previousById.get(row.id);
    const model = {
      id: row.id,
      name: row.name,
      inputPerMTok: row.input,
      outputPerMTok: row.output,
      usInference: known?.usInference ?? atLeast(versionOf(row.name), US_MIN_VERSION),
    };
    if (Math.abs(readMultiplier - multipliers.cacheRead) > EPSILON)
      model.cacheReadMultiplier = readMultiplier;
    if (fast.has(row.id)) model.fast = fast.get(row.id);
    return model;
  });
  return { ...previous, models };
}

function sameModelPrices(a, b) {
  return JSON.stringify(a.models) === JSON.stringify(b.models);
}

/** Confere formato e limites. Devolve a lista de problemas (vazia = pode gravar). */
export function validate(candidate, previous) {
  const problems = [];
  if (candidate.models.length < MIN_ROWS) problems.push(`only ${candidate.models.length} models were read`);
  const ids = new Set();
  for (const model of candidate.models) {
    if (ids.has(model.id)) problems.push(`${model.id} appears twice`);
    ids.add(model.id);
    const prices = [
      model.inputPerMTok,
      model.outputPerMTok,
      ...(model.fast ? [model.fast.inputPerMTok, model.fast.outputPerMTok] : []),
    ];
    if (prices.some((price) => !Number.isFinite(price) || price <= 0))
      problems.push(`${model.id} has a price that is not a positive number`);
    if (model.outputPerMTok < model.inputPerMTok)
      problems.push(`${model.id} charges less for output than for input`);
  }
  for (const old of previous.models) {
    const now = candidate.models.find((model) => model.id === old.id);
    if (now === undefined) {
      problems.push(`${old.id} disappeared from the page`);
      continue;
    }
    for (const [label, before, after] of [
      ["input", old.inputPerMTok, now.inputPerMTok],
      ["output", old.outputPerMTok, now.outputPerMTok],
    ]) {
      const ratio = after / before;
      if (ratio > MAX_RATIO || ratio < MIN_RATIO)
        problems.push(`${old.id} ${label} price moved from ${before} to ${after}, beyond the allowed change`);
    }
  }
  return problems;
}

export function planUpdate(previous, markdown, today) {
  const skip = previous.unpriced.map((entry) => entry.model);
  const rows = parseModelTable(markdown, skip);
  if (rows.length < MIN_ROWS)
    throw new PricingError(`only ${rows.length} model rows were read: the page format changed`);
  const candidate = buildTable(previous, rows, parseFastTable(markdown), today);
  const problems = validate(candidate, previous);
  if (problems.length > 0) throw new PricingError(problems.join("; "));
  const changed = !sameModelPrices(candidate, previous);
  const sameDay = previous.version.slice(0, 10) === today;
  const counter = sameDay ? Number(previous.version.split(".")[1] ?? 0) + 1 : null;
  const version = !changed ? previous.version : counter === null ? today : `${today}.${counter}`;
  const sources = previous.sources.map((source) =>
    source.url === SOURCE_URL ? { ...source, accessedAt: today } : source,
  );
  return { changed, table: { ...candidate, version, retrievedAt: today, sources } };
}

/** Grava com arquivo temporário e conferência; se algo falhar, a versão anterior volta. */
export function writeSafely(path, table) {
  const backup = `${path}.previous`;
  const temporary = `${path}.next`;
  const before = readFileSync(path, "utf8");
  writeFileSync(backup, before);
  try {
    writeFileSync(temporary, `${JSON.stringify(table, null, 2)}\n`);
    const reread = JSON.parse(readFileSync(temporary, "utf8"));
    if (JSON.stringify(reread) !== JSON.stringify(table))
      throw new PricingError("the file written is not the table built");
    renameSync(temporary, path);
    rmSync(backup);
  } catch (error) {
    writeFileSync(path, before);
    rmSync(temporary, { force: true });
    rmSync(backup, { force: true });
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const today = value("--today") ?? new Date().toISOString().slice(0, 10);
  const previous = JSON.parse(readFileSync(TABLE_PATH, "utf8"));
  let markdown;
  const file = value("--from-file");
  if (file !== undefined) {
    markdown = readFileSync(file, "utf8");
  } else {
    const response = await fetch(FETCH_URL, { headers: { accept: "text/markdown" } });
    if (!response.ok) throw new PricingError(`the price page answered ${response.status}`);
    markdown = await response.text();
  }
  const { changed, table } = planUpdate(previous, markdown, today);
  console.log(
    changed
      ? `Prices changed: version ${previous.version} -> ${table.version}.`
      : "Prices unchanged; the date was refreshed.",
  );
  if (flag("--dry-run")) return;
  writeSafely(TABLE_PATH, table);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`pricing update failed, the table was left as it was: ${error.message}`);
    process.exit(1);
  });
}
