/** Histórico de trocas: classificação, filtros e páginas. Sem texto de tela; o texto vem das mensagens. */

import { SwapKind, SwapOrigin, SwapOutcome, type SwapRecord } from "../../contracts/swapLog";
import { optionValue, passes, UNASSIGNED } from "../account-filter";

/** Quem pediu a troca, em grupos que a pessoa entende. */
export const Requester = {
  Terminal: "terminal",
  App: "app",
  Automatic: "automatic",
  Agent: "agent",
  Outside: "outside",
  Unknown: "unknown",
} as const;
export type Requester = (typeof Requester)[keyof typeof Requester];

const REQUESTER_OF: Readonly<Record<string, Requester>> = {
  [SwapOrigin.ManualSwap]: Requester.Terminal,
  [SwapOrigin.ManualAuto]: Requester.Terminal,
  [SwapOrigin.App]: Requester.App,
  [SwapOrigin.Scheduled]: Requester.Automatic,
  [SwapOrigin.LimitHook]: Requester.Automatic,
  [SwapOrigin.Client]: Requester.Automatic,
  [SwapOrigin.Agent]: Requester.Agent,
  [SwapOrigin.External]: Requester.Outside,
};

export function requesterOf(record: SwapRecord): Requester {
  return record.origin === undefined ? Requester.Unknown : (REQUESTER_OF[record.origin] ?? Requester.Unknown);
}

/** O que aconteceu, em grupos: troca feita, desfeita, não concluída. */
export const Happened = {
  Done: "done",
  Undone: "undone",
  NotDone: "not-done",
  Nothing: "nothing",
  Running: "running",
  Unknown: "unknown",
} as const;
export type Happened = (typeof Happened)[keyof typeof Happened];

export function happenedTo(record: SwapRecord): Happened {
  switch (record.outcome) {
    case SwapOutcome.Committed:
      return Happened.Done;
    case SwapOutcome.Restored:
      return Happened.Undone;
    case SwapOutcome.Refused:
    case SwapOutcome.RolledBack:
    case SwapOutcome.RestoreFailed:
      return Happened.NotDone;
    case SwapOutcome.Noop:
      return Happened.Nothing;
    case SwapOutcome.Running:
      return Happened.Running;
    default:
      return Happened.Unknown;
  }
}

/** Gravidade da linha: falha ao restaurar é a única que exige atenção; recusa e reversão são avisos. */
export function severityOf(record: SwapRecord): "ok" | "neutral" | "warning" | "danger" {
  switch (record.outcome) {
    case SwapOutcome.Committed:
    case SwapOutcome.Restored:
      return "ok";
    case SwapOutcome.RestoreFailed:
      return "danger";
    case SwapOutcome.Refused:
    case SwapOutcome.RolledBack:
      return "warning";
    default:
      return "neutral";
  }
}

export const isUndo = (record: SwapRecord) =>
  record.kind === SwapKind.Undo || record.kind === SwapKind.Restore;

export const Period = { Week: "7d", Month: "30d", All: "all" } as const;
export type Period = (typeof Period)[keyof typeof Period];

const PERIOD_DAYS: Readonly<Record<Period, number | null>> = {
  [Period.Week]: 7,
  [Period.Month]: 30,
  [Period.All]: null,
};

export interface HistoryFilter {
  readonly period: Period;
  /** `null`: todos. */
  readonly happened: Happened | null;
  readonly requester: Requester | null;
  /** Valores escolhidos no filtro de contas; vazio: todas. A troca entra se qualquer ponta dela for uma escolhida. */
  readonly accounts: readonly string[];
}

export const NO_FILTER: HistoryFilter = {
  period: Period.Month,
  happened: null,
  requester: null,
  accounts: [],
};

/** Mais recentes primeiro, com o filtro aplicado. `now` fixa o fim do período. */
export function applyFilter(
  records: readonly SwapRecord[],
  filter: HistoryFilter,
  now: Date,
): readonly SwapRecord[] {
  const days = PERIOD_DAYS[filter.period];
  const since = days === null ? Number.NEGATIVE_INFINITY : now.getTime() - days * 86_400_000;
  return records
    .filter((record) => new Date(record.startedAt).getTime() >= since)
    .filter((record) => filter.happened === null || happenedTo(record) === filter.happened)
    .filter((record) => filter.requester === null || requesterOf(record) === filter.requester)
    .filter((record) => passes(filter.accounts, record.from) || passes(filter.accounts, record.to))
    .toSorted((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
}

export const PAGE_SIZE = 15;

export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pages: number;
  /** Posição (1 a N) do primeiro e do último item da página, para "Mostrando 1 a 15 de 40". */
  readonly first: number;
  readonly last: number;
  readonly total: number;
}

export function paginate<T>(items: readonly T[], page: number, size = PAGE_SIZE): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  const slice = items.slice(start, start + size);
  return {
    items: slice,
    page: current,
    pages,
    first: slice.length === 0 ? 0 : start + 1,
    last: start + slice.length,
    total: items.length,
  };
}

/** Contas que aparecem como origem ou destino de alguma troca (ids e "sem conta"), sem repetir. */
export function recordAccountValues(records: readonly SwapRecord[]): string[] {
  const values = records.flatMap((record) => [optionValue(record.from), optionValue(record.to)]);
  return [...new Set(values)].sort(
    (a, b) => Number(a === UNASSIGNED) - Number(b === UNASSIGNED) || a.localeCompare(b),
  );
}
