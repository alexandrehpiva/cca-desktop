/** Unidade de cada ajuste numérico da troca automática, para o rótulo e o "Padrão: 85 %". */
export const Unit = {
  Percent: "percent",
  Minutes: "minutes",
  Hours: "hours",
  Seconds: "seconds",
  Milliseconds: "ms",
  Points: "points",
  Times: "times",
  Runs: "runs",
} as const;
export type Unit = (typeof Unit)[keyof typeof Unit];

const UNIT_KEYS: Readonly<Record<Unit, readonly string[]>> = {
  [Unit.Percent]: [
    "thresholdPercent",
    "ceilingPercent",
    "returnMarginPercent",
    "minCandidateSlackPercent",
    "minDestinationGainPercent",
    "harvestMinSlackPercent",
    "nearResetCeilingPercent",
    "safetyMarginPercent",
    "emergencySlackPercent",
    "balance.floorPercent",
  ],
  [Unit.Minutes]: [
    "minMinutesBetweenSwaps",
    "minRunwayMinutes",
    "projectionHorizonMinutes",
    "projectionLookbackMinutes",
    "projectionShortMinutes",
    "projectionMinSpanMinutes",
    "nearResetFiveHourMinutes",
    "fiveHourRenewalMinutes",
    "swapPersistMinutes",
    "respectManualMinutes",
  ],
  [Unit.Hours]: ["harvestWeekHours", "nearResetWeekHours"],
  [Unit.Seconds]: [
    "checkMinSeconds",
    "checkMaxSeconds",
    "measureLatencySeconds",
    "inactiveMeasureSeconds",
    "minMeasureSeconds",
    "runLockWaitSeconds",
    "swapSlowNotifySeconds",
    "notify.dialogTimeoutSeconds",
  ],
  [Unit.Milliseconds]: ["swapRetryInitialMs", "swapRetryMaxMs", "urgentRecentWriteMs"],
  [Unit.Points]: ["balance.spreadPoints"],
  [Unit.Times]: ["balance.weekWeight", "projectionSafetyFactor"],
  [Unit.Runs]: ["unmeasuredSwapRounds"],
};

const BY_KEY: ReadonlyMap<string, Unit> = new Map(
  (Object.entries(UNIT_KEYS) as [Unit, readonly string[]][]).flatMap(([unit, keys]) =>
    keys.map((key) => [key, unit] as const),
  ),
);

export function unitOf(key: string): Unit | undefined {
  return BY_KEY.get(key);
}
