/** A lista de preços da tela: todo modelo conhecido (tabela, usados no período e preços da pessoa) com o preço em uso. */
import { normalizeModelId, type PriceOverrides, type PriceTable, type UnpricedKind } from "./pricing";

export const PriceSource = { Table: "table", Own: "own", None: "none" } as const;
export type PriceSource = (typeof PriceSource)[keyof typeof PriceSource];

export interface PriceRowData {
  readonly id: string;
  readonly name: string;
  readonly source: PriceSource;
  /** Preço em uso, em dólar por milhão de tokens; `null` quando o modelo não tem preço. */
  readonly input: number | null;
  readonly output: number | null;
  /** Preço da tabela, quando o modelo está nela (serve para voltar a ele). */
  readonly table: { readonly input: number; readonly output: number } | null;
  /** Por que a tabela não tem preço único para o modelo, quando ela sabe. */
  readonly note: UnpricedKind | null;
}

/**
 * Sem preço primeiro (para preencher), depois a ordem da tabela, depois os modelos que só existem como preço da pessoa.
 * `used` são os modelos vistos no consumo (nomes normalizados).
 */
export function buildPriceRows(
  table: PriceTable,
  overrides: PriceOverrides,
  used: readonly string[],
): PriceRowData[] {
  const tableIds = table.models.map((model) => model.id);
  const ids = [...new Set([...tableIds, ...used.map(normalizeModelId), ...Object.keys(overrides)])].filter(
    (id) => id !== "",
  );
  const rows = ids.map((id): PriceRowData => {
    const entry = table.models.find((model) => model.id === id);
    const own = overrides[id];
    const note = table.unpriced.find((item) => normalizeModelId(item.model) === id)?.kind ?? null;
    const tablePrice =
      entry === undefined ? null : { input: entry.inputPerMTok, output: entry.outputPerMTok };
    if (own !== undefined) {
      return {
        id,
        name: entry?.name ?? id,
        source: PriceSource.Own,
        input: own.inputPerMTok,
        output: own.outputPerMTok,
        table: tablePrice,
        note,
      };
    }
    return {
      id,
      name: entry?.name ?? id,
      source: tablePrice === null ? PriceSource.None : PriceSource.Table,
      input: tablePrice?.input ?? null,
      output: tablePrice?.output ?? null,
      table: tablePrice,
      note,
    };
  });
  const missing = rows.filter((row) => row.source === PriceSource.None);
  return [...missing, ...rows.filter((row) => row.source !== PriceSource.None)];
}

/** Número de preço digitado: zero ou mais, finito, com ponto ou vírgula. `null` quando inválido (inclusive vazio). */
export function parsePrice(text: string): number | null {
  const clean = text.trim();
  if (!/^\d+([.,]\d+)?$/.test(clean)) return null;
  const value = Number(clean.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

export function matchesFilter(row: PriceRowData, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === "" || row.id.includes(needle) || row.name.toLowerCase().includes(needle);
}
