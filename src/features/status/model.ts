/** Do relatório do `cca status` ao que a tela mostra. Só números medidos viram número; o resto fica sem valor. */
import { AccountState, type AccountStatus, type StatusReport } from "../../contracts/status";

/** Medida mais velha do que isto mostra a idade (AC-03). */
export const STALE_AFTER_MINUTES = 5;

export interface UsageWindow {
  readonly percent: number | null;
  readonly resetsAt: Date | null;
  /** O horário de renovação já passou: o número é da janela anterior. */
  readonly renewed: boolean;
}

export interface AccountReading {
  readonly id: string;
  readonly name: string;
  readonly accountClass: AccountStatus["class"];
  readonly state: AccountState;
  readonly active: boolean;
  /** `null` quando a conta não tem medida confiável: nunca um número no lugar. */
  readonly fiveHour: UsageWindow | null;
  readonly weekly: UsageWindow | null;
  readonly blockedUntil: Date | null;
  /** A pessoa pediu que a troca automática nunca escolha esta conta como destino. */
  readonly excludedFromAuto: boolean;
  /**
   * Sobra efetiva calculada pelo cca, a mesma que guia a troca automática (0 a 100, da janela que acaba primeiro).
   * `null`: a conta não tem medida; ausente: o cca instalado ainda não informa.
   */
  readonly effectiveSlackPercent?: number | null;
  /** Idade da medida em minutos; só quando passou de `STALE_AFTER_MINUTES`. */
  readonly ageMinutes: number | null;
}

function parseInstant(value: string | null): Date | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function windowOf(percent: number | null, resetsAt: string | null, now: Date): UsageWindow | null {
  if (percent === null) return null;
  const reset = parseInstant(resetsAt);
  return { percent, resetsAt: reset, renewed: reset !== null && reset.getTime() <= now.getTime() };
}

/** Só estes estados trazem uma medida que pertence à conta mostrada. */
function carriesMeasure(account: AccountStatus): boolean {
  const readable = account.state === AccountState.Available || account.state === AccountState.Blocked;
  return readable && account.usage.measured;
}

function slackOf(account: AccountStatus, measured: boolean): Pick<AccountReading, "effectiveSlackPercent"> {
  const slack = account.usage.effectiveSlack;
  if (slack === undefined) return {};
  return { effectiveSlackPercent: measured && slack !== null ? slack.percent : null };
}

export function readAccount(account: AccountStatus, activeId: string | null, now: Date): AccountReading {
  const measured = carriesMeasure(account);
  const measuredAt = measured ? parseInstant(account.usage.measuredAt) : null;
  const minutes = measuredAt === null ? null : Math.floor((now.getTime() - measuredAt.getTime()) / 60_000);
  return {
    id: account.id,
    name: account.label.trim() === "" ? account.id : account.label,
    accountClass: account.class,
    state: account.state,
    active: activeId !== null && account.id === activeId,
    fiveHour: measured ? windowOf(account.usage.fiveHourPercent, account.usage.fiveHourResetsAt, now) : null,
    weekly: measured ? windowOf(account.usage.weeklyPercent, account.usage.weeklyResetsAt, now) : null,
    blockedUntil: account.state === AccountState.Blocked ? parseInstant(account.usage.blockedUntil) : null,
    excludedFromAuto: account.excludedFromAuto === true,
    ...slackOf(account, measured),
    ageMinutes: minutes !== null && minutes > STALE_AFTER_MINUTES ? minutes : null,
  };
}

/** A conta em uso primeiro; as demais na ordem em que o cca as lista. */
export function readAccounts(report: StatusReport, now: Date): readonly AccountReading[] {
  const activeId = report.slot?.activeAccountId ?? null;
  const readings = report.accounts.map((account) => readAccount(account, activeId, now));
  return [...readings.filter((r) => r.active), ...readings.filter((r) => !r.active)];
}

/** Idade da medida mais antiga entre as medidas da lista, para o resumo da tela. */
export function oldestAgeMinutes(readings: readonly AccountReading[]): number | null {
  const ages = readings.flatMap((reading) => (reading.ageMinutes === null ? [] : [reading.ageMinutes]));
  return ages.length === 0 ? null : Math.max(...ages);
}
