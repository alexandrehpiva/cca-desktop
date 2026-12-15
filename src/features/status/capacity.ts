/**
 * Uso total das contas: quanto ainda sobra em cada conta e no conjunto.
 * Função pura sobre as leituras da tela; só número medido entra na conta, o resto mostra o estado.
 *
 * - livre de uma janela = 100 - usado;
 * - sobra da conta = o quanto ainda dá para gastar nela antes de a troca automática sair dela. É o número que o
 *   próprio cca calcula para guiar a troca (vale a janela que acaba primeiro, a de 5 horas ou a da semana);
 * - sem esse número (cca antigo), a sobra é a do livre mais apertado: o menor entre o livre de 5 horas e o da semana;
 * - total = média da sobra das contas que têm medida.
 */
import type { AccountState } from "../../contracts/status";
import type { AccountReading } from "./model";

export const FULL_PERCENT = 100;

export const CapacityKind = {
  /** A sobra é um número e a conta entra na média. */
  Counted: "counted",
  /** Nada sobra (alguma janela chegou a 100%): a sobra é zero e a conta entra na média. */
  Exhausted: "exhausted",
  /** Falta medida: mostra o estado, sem número, fora da média. */
  Unmeasured: "unmeasured",
} as const;
export type CapacityKind = (typeof CapacityKind)[keyof typeof CapacityKind];

/** De onde veio a sobra: do cálculo do cca (o da troca automática) ou estimada pela janela mais cheia. */
export const SpareSource = { Reported: "reported", Estimated: "estimated" } as const;
export type SpareSource = (typeof SpareSource)[keyof typeof SpareSource];

export interface CapacityRow {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly state: AccountState;
  readonly kind: CapacityKind;
  /** Percentuais usados (0 a 100); `null` sem medida. */
  readonly fiveHourUsed: number | null;
  readonly weeklyUsed: number | null;
  readonly fiveHourFree: number | null;
  readonly weeklyFree: number | null;
  /** `null` quando a conta não tem medida. */
  readonly spare: number | null;
  /** `null` junto com `spare`. */
  readonly spareSource: SpareSource | null;
}

export interface CapacityTotal {
  readonly rows: readonly CapacityRow[];
  /** Média da sobra das contas contadas; `null` quando nenhuma conta tem medida. */
  readonly total: number | null;
  readonly counted: number;
  readonly accounts: number;
  /** Alguma sobra contada foi estimada (o cca instalado não informa a calculada): a tela avisa. */
  readonly estimated: boolean;
}

function clamp(percent: number): number {
  if (Number.isNaN(percent)) return 0;
  return Math.min(FULL_PERCENT, Math.max(0, percent));
}

function usedOf(window: AccountReading["fiveHour"]): number | null {
  return window?.percent == null ? null : clamp(window.percent);
}

function freeOf(used: number | null): number | null {
  return used === null ? null : FULL_PERCENT - used;
}

/** A sobra e de onde veio; `null` sem medida. O número do cca vale mais que a estimativa da tela. */
function spareOf(
  reading: AccountReading,
  fiveHourFree: number | null,
  weeklyFree: number | null,
): { readonly spare: number; readonly source: SpareSource } | null {
  const reported = reading.effectiveSlackPercent;
  if (reported === null) return null;
  if (reported !== undefined) return { spare: clamp(reported), source: SpareSource.Reported };
  if (fiveHourFree === null || weeklyFree === null) return null;
  return { spare: Math.min(fiveHourFree, weeklyFree), source: SpareSource.Estimated };
}

export function capacityRow(reading: AccountReading): CapacityRow {
  const fiveHourUsed = usedOf(reading.fiveHour);
  const weeklyUsed = usedOf(reading.weekly);
  const fiveHourFree = freeOf(fiveHourUsed);
  const weeklyFree = freeOf(weeklyUsed);
  const base = {
    id: reading.id,
    name: reading.name,
    active: reading.active,
    state: reading.state,
    fiveHourUsed,
    weeklyUsed,
    fiveHourFree,
    weeklyFree,
  };
  const found = spareOf(reading, fiveHourFree, weeklyFree);
  if (found === null) return { ...base, kind: CapacityKind.Unmeasured, spare: null, spareSource: null };
  const kind = found.spare === 0 ? CapacityKind.Exhausted : CapacityKind.Counted;
  return { ...base, kind, spare: found.spare, spareSource: found.source };
}

export function computeCapacity(readings: readonly AccountReading[]): CapacityTotal {
  const rows = readings.map(capacityRow);
  const counted = rows.filter((row) => row.spare !== null);
  const spares = counted.map((row) => row.spare ?? 0);
  const total = spares.length === 0 ? null : spares.reduce((sum, value) => sum + value, 0) / spares.length;
  const estimated = counted.some((row) => row.spareSource === SpareSource.Estimated);
  return { rows, total, counted: spares.length, accounts: rows.length, estimated };
}
