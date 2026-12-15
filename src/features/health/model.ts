/** Estado de saúde do agendamento, do vigia e do roteador, a partir do que o cca informa. Sem texto de tela. */

import { ScheduleTarget } from "../../contracts/ccaSettings";
import type { Result } from "../../contracts/gateway";
import { type AutoStatus, type GuardStatus, GuardVerdict, type RouterStatus } from "../../contracts/health";
import type { HealthReading } from "../../platform/history";

export const HealthState = {
  Running: "running",
  Stopped: "stopped",
  Paused: "paused",
  /** Não está em uso (nunca foi instalado ou ligado): não é um defeito. */
  Off: "off",
  /** Não foi possível ler. */
  Unknown: "unknown",
} as const;
export type HealthState = (typeof HealthState)[keyof typeof HealthState];

/** Motivo do estado; cada um tem texto próprio ("por quê" e "o que fazer") nas mensagens. */
export const HealthReason = {
  ScheduleRunning: "schedule-running",
  ScheduleNeverRan: "schedule-never-ran",
  ScheduleSilent: "schedule-silent",
  GuardFree: "guard-free",
  GuardNeverChecked: "guard-never-checked",
  GuardLastCheckFailed: "guard-last-check-failed",
  GuardPausedMarkMissing: "guard-paused-mark-missing",
  GuardPausedLabFailed: "guard-paused-lab-failed",
  GuardPausedUnreadable: "guard-paused-unreadable",
  GuardPausedIncoherentSlot: "guard-paused-incoherent-slot",
  GuardPausedOther: "guard-paused-other",
  GuardWatchStopped: "guard-watch-stopped",
  GuardWatchHung: "guard-watch-hung",
  GuardWatchNotMeasuring: "guard-watch-not-measuring",
  RouterUp: "router-up",
  RouterNotInUse: "router-not-in-use",
  RouterDown: "router-down",
  RouterDownPointed: "router-down-pointed",
  ReadFailed: "read-failed",
} as const;
export type HealthReason = (typeof HealthReason)[keyof typeof HealthReason];

export interface HealthItem {
  readonly target: ScheduleTarget;
  readonly state: HealthState;
  readonly reason: HealthReason;
  /** Gravidade para a cor e para a ordem de atenção. */
  readonly severity: "ok" | "neutral" | "warning" | "danger";
  /** Instante relevante para o texto (último ciclo, pausa, início), quando houver. */
  readonly at: string | null;
  /** Versão do Claude Code ligada ao motivo, quando houver. */
  readonly claudeVersion: string | null;
  /** O agendamento que a pessoa pode reinstalar para tentar de novo; nulo quando não há o que reativar. */
  readonly reactivates: ScheduleTarget | null;
}

const PAUSE_REASONS: Readonly<Record<string, HealthReason>> = {
  "mark-missing": HealthReason.GuardPausedMarkMissing,
  "lab-failed": HealthReason.GuardPausedLabFailed,
  unreadable: HealthReason.GuardPausedUnreadable,
  "incoherent-slot": HealthReason.GuardPausedIncoherentSlot,
};

function unreadable(target: ScheduleTarget): HealthItem {
  return {
    target,
    state: HealthState.Unknown,
    reason: HealthReason.ReadFailed,
    severity: "neutral",
    at: null,
    claudeVersion: null,
    reactivates: null,
  };
}

function scheduleItem(status: AutoStatus): HealthItem {
  const base = { target: ScheduleTarget.Auto, claudeVersion: null } as const;
  if (status.lastTickAt === null) {
    return {
      ...base,
      state: HealthState.Off,
      reason: HealthReason.ScheduleNeverRan,
      severity: "neutral",
      at: null,
      reactivates: ScheduleTarget.Auto,
    };
  }
  if (status.silent) {
    return {
      ...base,
      state: HealthState.Stopped,
      reason: HealthReason.ScheduleSilent,
      severity: "danger",
      at: status.lastTickAt,
      reactivates: ScheduleTarget.Auto,
    };
  }
  return {
    ...base,
    state: HealthState.Running,
    reason: HealthReason.ScheduleRunning,
    severity: "ok",
    at: status.lastTickAt,
    reactivates: null,
  };
}

function guardItem(status: GuardStatus): HealthItem {
  const base = { target: ScheduleTarget.Guard } as const;
  if (status.paused !== null) {
    return {
      ...base,
      state: HealthState.Paused,
      reason: PAUSE_REASONS[status.paused.reason] ?? HealthReason.GuardPausedOther,
      severity: "warning",
      at: status.paused.at,
      claudeVersion: status.paused.version,
      reactivates: null,
    };
  }
  const verdict = status.watchdog?.verdict;
  const watching: Readonly<Record<string, HealthReason>> = {
    [GuardVerdict.Stopped]: HealthReason.GuardWatchStopped,
    [GuardVerdict.Hung]: HealthReason.GuardWatchHung,
    [GuardVerdict.NotMeasuring]: HealthReason.GuardWatchNotMeasuring,
  };
  const watchReason = verdict === undefined ? undefined : watching[verdict];
  if (watchReason !== undefined) {
    return {
      ...base,
      state: HealthState.Stopped,
      reason: watchReason,
      severity: "danger",
      at: status.watchdog?.at ?? null,
      claudeVersion: null,
      reactivates: ScheduleTarget.Auto,
    };
  }
  if (status.lastCheck === null) {
    return {
      ...base,
      state: HealthState.Off,
      reason: HealthReason.GuardNeverChecked,
      severity: "neutral",
      at: null,
      claudeVersion: null,
      reactivates: ScheduleTarget.Guard,
    };
  }
  if (!status.lastCheck.ok) {
    return {
      ...base,
      state: HealthState.Stopped,
      reason: HealthReason.GuardLastCheckFailed,
      severity: "warning",
      at: status.lastCheck.at,
      claudeVersion: null,
      reactivates: null,
    };
  }
  return {
    ...base,
    state: HealthState.Running,
    reason: HealthReason.GuardFree,
    severity: "ok",
    at: status.lastCheck.at,
    claudeVersion: null,
    reactivates: null,
  };
}

function routerItem(status: RouterStatus): HealthItem {
  const base = { target: ScheduleTarget.Router, claudeVersion: null } as const;
  if (status.up) {
    return {
      ...base,
      state: HealthState.Running,
      reason: HealthReason.RouterUp,
      severity: "ok",
      at: status.startedAt,
      reactivates: null,
    };
  }
  if (status.settingsPointsToRouter) {
    return {
      ...base,
      state: HealthState.Stopped,
      reason: HealthReason.RouterDownPointed,
      severity: "danger",
      at: null,
      reactivates: ScheduleTarget.Router,
    };
  }
  if (status.scheduled || status.installedInSettings) {
    return {
      ...base,
      state: HealthState.Stopped,
      reason: HealthReason.RouterDown,
      severity: "warning",
      at: null,
      reactivates: ScheduleTarget.Router,
    };
  }
  return {
    ...base,
    state: HealthState.Off,
    reason: HealthReason.RouterNotInUse,
    severity: "neutral",
    at: null,
    reactivates: null,
  };
}

const read = <T, R>(result: Result<T>, target: ScheduleTarget, item: (value: T) => R): R | HealthItem =>
  result.ok ? item(result.value) : unreadable(target);

/** As três partes, na ordem da tela. Uma parte ilegível não esconde as outras. */
export function describeHealth(reading: HealthReading): readonly HealthItem[] {
  return [
    read(reading.schedule, ScheduleTarget.Auto, scheduleItem),
    read(reading.guard, ScheduleTarget.Guard, guardItem),
    read(reading.router, ScheduleTarget.Router, routerItem),
  ];
}

/** Algo pede atenção: parado ou pausado (o que está desligado de propósito ou sem leitura não conta como defeito). */
export function needsAttention(items: readonly HealthItem[]): boolean {
  return items.some((item) => item.severity === "warning" || item.severity === "danger");
}
