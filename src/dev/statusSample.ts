/**
 * Contas fictícias para o desenvolvimento e os testes. Os nomes e números não são de ninguém.
 * Os horários são relativos a `now`, para a tela mostrar idades e renovações coerentes.
 */
import { AccountState, type AccountStatus, type StatusReport } from "../contracts/status";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const iso = (now: Date, offsetMs: number) => new Date(now.getTime() + offsetMs).toISOString();

interface Spec {
  readonly id: string;
  readonly label: string;
  readonly class: AccountStatus["class"];
  readonly state: AccountState;
  readonly measuredMinutesAgo: number | null;
  readonly five: number | null;
  readonly week: number | null;
}

/** Quatro contas medidas, para ver o total das contas com números redondos. */
const TOTAL_SPECS: readonly Spec[] = [
  [0, 33],
  [0, 99],
  [0, 98],
  [0, 76],
].map(([five, week], index) => ({
  id: `conta-${index + 1}`,
  label: `Conta ${index + 1}`,
  class: index % 2 === 0 ? "work" : "personal",
  state: AccountState.Available,
  measuredMinutesAgo: 1,
  five: five ?? 0,
  week: week ?? 0,
}));

const SPECS: readonly Spec[] = [
  {
    id: "conta-a",
    label: "Conta A",
    class: "work",
    state: AccountState.Available,
    measuredMinutesAgo: 2,
    five: 42,
    week: 18.5,
  },
  {
    id: "conta-b",
    label: "Conta B",
    class: "work",
    state: AccountState.Blocked,
    measuredMinutesAgo: 12,
    five: 100,
    week: 61,
  },
  {
    id: "conta-c",
    label: "Conta C",
    class: "personal",
    state: AccountState.Unmeasured,
    measuredMinutesAgo: null,
    five: null,
    week: null,
  },
  {
    id: "conta-d",
    label: "Conta D",
    class: "personal",
    state: AccountState.NoLogin,
    measuredMinutesAgo: null,
    five: null,
    week: null,
  },
  {
    id: "conta-e",
    label: "Conta E",
    class: "work",
    state: AccountState.IdentityMismatch,
    measuredMinutesAgo: null,
    five: null,
    week: null,
  },
];

/** Peso da semana por ponto de 5 h que o cca usa quando ainda não aprendeu o da conta (mesma regra da troca automática). */
const WEEK_PER_FIVE_HOUR_POINT = 0.15;

/**
 * A sobra efetiva como o cca a calcula para guiar a troca: o que ainda dá para gastar antes de a primeira janela
 * parar a conta (a semana vale 1 / 0,15 pontos de 5 h por ponto livre). `null` sem medida.
 */
function effectiveSlackOf(spec: Spec) {
  if (spec.five === null || spec.week === null) return null;
  if (spec.state === AccountState.Blocked) return { percent: 0, points: 0, bottleneck: "five-hour" };
  const fiveLeft = Math.max(0, 100 - spec.five);
  const weekLeft = Math.max(0, 100 - spec.week);
  const weekInFive = weekLeft / WEEK_PER_FIVE_HOUR_POINT;
  return weekInFive < fiveLeft
    ? { percent: weekLeft, points: weekInFive, bottleneck: "week" }
    : { percent: fiveLeft, points: fiveLeft, bottleneck: "five-hour" };
}

function account(spec: Spec, activeId: string, now: Date, reportsSlack: boolean): AccountStatus {
  const measured = spec.measuredMinutesAgo !== null;
  const blocked = spec.state === AccountState.Blocked;
  return {
    id: spec.id,
    label: spec.label,
    class: spec.class,
    orgName: null,
    emailMasked: null,
    accountHash: null,
    sameRealAccountAs: [],
    state: spec.state,
    inSlot: spec.id === activeId,
    blockedReason: null,
    usage: {
      measured,
      measuredAt: iso(now, -(spec.measuredMinutesAgo ?? 0) * MINUTE),
      fiveHourPercent: spec.five,
      fiveHourResetsAt: measured ? iso(now, 3 * HOUR) : null,
      weeklyPercent: spec.week,
      weeklyResetsAt: measured ? iso(now, 52 * HOUR) : null,
      blocked,
      blockedUntil: blocked ? iso(now, 90 * MINUTE) : null,
      headroomPercent: spec.five === null ? null : 100 - spec.five,
      ...(reportsSlack ? { effectiveSlack: effectiveSlackOf(spec) } : {}),
    },
  };
}

/** Doze contas, para provar que o painel da bandeja só rola quando bate no limite da tela. */
const MANY_SPECS: readonly Spec[] = Array.from({ length: 12 }, (_, index) => ({
  id: `conta-${index + 1}`,
  label: `Conta ${index + 1}`,
  class: index % 3 === 0 ? "work" : "personal",
  state: AccountState.Available,
  measuredMinutesAgo: 1 + index,
  five: (index * 17) % 100,
  week: (index * 29 + 7) % 100,
}));

export const SampleVariant = {
  States: "states",
  Single: "single",
  Empty: "empty",
  Total: "total",
  /** As mesmas quatro contas, de um `cca` antigo que não informa a sobra efetiva. */
  TotalLegacy: "total-legacy",
  Many: "many",
} as const;
export type SampleVariant = (typeof SampleVariant)[keyof typeof SampleVariant];

/** Relatório no formato do `cca status --json`, versão 1. */
export function sampleReport(now: Date, variant: SampleVariant = SampleVariant.States): StatusReport {
  const specs =
    variant === SampleVariant.Empty
      ? []
      : variant === SampleVariant.Single
        ? SPECS.slice(0, 1)
        : variant === SampleVariant.Total || variant === SampleVariant.TotalLegacy
          ? TOTAL_SPECS
          : variant === SampleVariant.Many
            ? MANY_SPECS
            : SPECS;
  const activeId = specs[0]?.id ?? null;
  return {
    version: 1,
    generatedAt: now.toISOString(),
    live: false,
    accounts: specs.map((spec) => account(spec, activeId ?? "", now, variant !== SampleVariant.TotalLegacy)),
    slot: activeId === null ? null : { activeAccountId: activeId, changedAt: iso(now, -5 * HOUR) },
  };
}

/** Mede de novo: as contas com leitura passam a ter medida de agora. */
export function measuredAgain(report: StatusReport, now: Date): StatusReport {
  return {
    ...report,
    generatedAt: now.toISOString(),
    live: true,
    accounts: report.accounts.map((entry) =>
      entry.usage.measured ? { ...entry, usage: { ...entry.usage, measuredAt: now.toISOString() } } : entry,
    ),
  };
}
