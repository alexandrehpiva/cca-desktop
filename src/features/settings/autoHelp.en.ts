/** Help text of every automatic swap setting (English). Base: the settings table of the plan. */
export interface AutoHelpEntry {
  readonly label: string;
  readonly hint: string;
}

const KEYS = [
  "thresholdPercent",
  "ceilingPercent",
  "projectionHorizonMinutes",
  "projectionSafetyFactor",
  "minMinutesBetweenSwaps",
  "preferClass",
  "returnMarginPercent",
  "minCandidateSlackPercent",
  "minRunwayMinutes",
  "minDestinationGainPercent",
  "moveToFirstReturn",
  "weekExpiryEnabled",
  "harvestWeekHours",
  "burnExpiring",
  "harvestMinSlackPercent",
  "nearResetWeekHours",
  "nearResetFiveHourMinutes",
  "nearResetCeilingPercent",
  "respectManualMinutes",
  "unmeasuredSwapRounds",
  "checkMinSeconds",
  "checkMaxSeconds",
  "projectionLookbackMinutes",
  "safetyMarginPercent",
  "projectionShortMinutes",
  "projectionMinSpanMinutes",
  "measureLatencySeconds",
  "inactiveMeasureSeconds",
  "emergencySlackPercent",
  "weekPerFiveHourPoint",
  "fiveHourRenewalMinutes",
  "minMeasureSeconds",
  "unknownLoadPercentPerMinute",
  "swapPersistMinutes",
  "swapRetryInitialMs",
  "swapRetryMaxMs",
  "urgentRecentWriteMs",
  "runLockWaitSeconds",
  "swapSlowNotifySeconds",
  "autoMode",
  "notifyOnly",
  "balance.spreadPoints",
  "balance.floorPercent",
  "balance.weekWeight",
] as const;
export type AutoHelpKey = (typeof KEYS)[number];
export type AutoHelp = Readonly<Record<AutoHelpKey, AutoHelpEntry>>;
export const AUTO_HELP_KEYS: readonly AutoHelpKey[] = KEYS;

export const autoHelpEn: AutoHelp = {
  thresholdPercent: {
    label: "Switch when usage reaches",
    hint: "Percent of the worst window, the 5 h one or the week, from which the account in use stops being the preferred one. Higher: fewer switches and more risk of hitting the limit. Lower: more switches and more accounts with room.",
  },
  ceilingPercent: {
    label: "Absolute ceiling",
    hint: "Above this value the account leaves at once, without waiting for the minimum interval and without looking at anything else. It is the safety net: set too high, it leaves little margin between two measurements.",
  },
  projectionHorizonMinutes: {
    label: "Leave early: pace horizon",
    hint: "If recent use fills the account in a few minutes, it leaves before reaching the limit. This is how many minutes ahead cca looks. Higher: leaves sooner. Useful with several agents at once.",
  },
  projectionSafetyFactor: {
    label: "Leave early: pace factor",
    hint: "How much the measured pace is multiplied, to count agents that start between two measurements. Factor 1 trusts the measured pace with no margin; higher leaves sooner.",
  },
  minMinutesBetweenSwaps: {
    label: "Least time between switches",
    hint: "After a switch, cca waits this long before another one that is not urgent. Lower: more back and forth. Does not apply to a blocked account or to the ceiling.",
  },
  preferClass: {
    label: "Prefer accounts of",
    hint: "Among similar accounts, picks one of this class, and goes back to it when it has room. It breaks ties and is the way back when there is room.",
  },
  returnMarginPercent: {
    label: "Margin to return to the preferred class",
    hint: "How many points below the threshold an account of the preferred class must be before cca goes back to it.",
  },
  minCandidateSlackPercent: {
    label: "Least room on the destination",
    hint: "The account that receives needs at least this much room. In an emergency, the emergency room is enough. Higher: roomier destinations, fewer options.",
  },
  minRunwayMinutes: {
    label: "Least running time on the destination",
    hint: "It does not move to an account that would run out before this time, at the current pace. Higher: avoids small accounts with many agents.",
  },
  minDestinationGainPercent: {
    label: "Least difference between full accounts",
    hint: "Between two accounts above the threshold, it only switches if the other is at least this many points lighter. Avoids swapping places over one point.",
  },
  moveToFirstReturn: {
    label: "When all are spent",
    hint: "When no account fits, moves to the one that returns first, so no switch is needed at renewal. Off: it only waits and tells you.",
  },
  weekExpiryEnabled: {
    label: "Use the week that is about to expire",
    hint: "If an account's week is about to renew with room left, it is used to the end, without waiting for the limit. Off: the leftover of the week is lost, and the limit also holds at renewal time.",
  },
  harvestWeekHours: {
    label: "Window before renewal",
    hint: "How many hours before the week renews it starts to count as about to expire. Only applies with the switch above on. Higher: uses it sooner and more often, with more back and forth and more accounts taken to the block. Lower: loses more leftover.",
  },
  burnExpiring: {
    label: "Spend the account in use until it blocks",
    hint: "With the week switch on, the account in use, with its week about to expire, goes on until it blocks. Off: the account in use obeys the limit even in a week about to expire, and only the other accounts keep being used first.",
  },
  harvestMinSlackPercent: {
    label: "Least room to use another account",
    hint: "An account is only used ahead of the others if at least this much of its week is left. Higher: only what is worth the move.",
  },
  nearResetWeekHours: {
    label: "Near renewal: week",
    hint: "If the week that limits the account renews within this window, the account may go past the limit and stay up to this rule's ceiling, because what is missing comes back by itself. It is a separate rule with its own window. It moves in steps of 5 hours, at least 5 h.",
  },
  nearResetFiveHourMinutes: {
    label: "Near renewal: 5 h window",
    hint: "If the 5 h window renews within this time, the account may go past the limit and up to this rule's ceiling. Larger windows hold the account longer before the limit.",
  },
  nearResetCeilingPercent: {
    label: "Near renewal: up to how much",
    hint: "With renewal near, up to what percent the account in use may go before it leaves.",
  },
  respectManualMinutes: {
    label: "Respect my manual switch",
    hint: "After you switch account, cca does not switch back by itself for this long, unless the account blocks.",
  },
  unmeasuredSwapRounds: {
    label: "Account with no measurement",
    hint: "How many checks in a row without measuring the account in use before it is swapped for a measured one with room. Higher: tolerates measurement failure for longer.",
  },
  checkMinSeconds: {
    label: "Check pace: the fastest",
    hint: "The shortest time between two checks, when use is high or close to an exit. Faster detects sooner and measures more often.",
  },
  checkMaxSeconds: {
    label: "Check pace: the slowest",
    hint: "The longest time between two checks, with the account idle. With everything calm, every 5 minutes.",
  },
  projectionLookbackMinutes: {
    label: "How much history counts in the pace",
    hint: "How many minutes of history go into the calculation of the pace of use.",
  },
  safetyMarginPercent: {
    label: "Projection margin",
    hint: "The account leaves sooner if, at the current pace, it would reach 100% minus this margin inside the horizon.",
  },
  projectionShortMinutes: {
    label: "Short window of the pace",
    hint: "Recent stretch, in minutes, whose slope counts as the short-term pace.",
  },
  projectionMinSpanMinutes: {
    label: "Shortest span to measure the pace",
    hint: "The shortest stretch, in minutes, over which the pace is measured. Points closer than this are not trusted.",
  },
  measureLatencySeconds: {
    label: "How long a measurement takes",
    hint: "At most how long one measurement of the account in use takes. cca uses it to not check faster than this and to get ahead of an exit.",
  },
  inactiveMeasureSeconds: {
    label: "Age of the other accounts' measurement",
    hint: "The other accounts are only measured for real when their numbers are older than this; the rest of the time what is already known applies.",
  },
  emergencySlackPercent: {
    label: "Destination room in an emergency",
    hint: "Room the destination needs when the account in use is blocked, at 99% or about to overflow.",
  },
  weekPerFiveHourPoint: {
    label: "Cost of a 5 h point on the week",
    hint: "In the effective room: how many week points one point of the 5 h window costs. cca learns it per account, when the history is long enough.",
  },
  fiveHourRenewalMinutes: {
    label: "Renewal of the 5 h window",
    hint: "In the effective room: a 5 h window that renews within this many minutes counts as already renewed.",
  },
  minMeasureSeconds: {
    label: "Least time between measurements",
    hint: "Least time between two real measurements; a check that comes sooner uses what is already known.",
  },
  unknownLoadPercentPerMinute: {
    label: "Assumed pace when the load is unknown",
    hint: "Points per minute of the destination account's 5 h window that cca assumes when no load is known and sessions are open. Zero: no floor.",
  },
  swapPersistMinutes: {
    label: "How long an urgent switch keeps trying",
    hint: "An urgent switch keeps trying for this long before it is left to the next check. Zero: only a few attempts.",
  },
  swapRetryInitialMs: {
    label: "First wait between attempts",
    hint: "How long cca waits, in milliseconds, before trying again an urgent switch that did not go through. The wait grows with each attempt.",
  },
  swapRetryMaxMs: {
    label: "Longest wait between attempts",
    hint: "The longest wait, in milliseconds, between attempts of an urgent switch.",
  },
  urgentRecentWriteMs: {
    label: "Tolerance for a login just used, in an urgent switch",
    hint: "How long, in milliseconds, Claude Code must have gone without using the login before an urgent switch. Other switches wait 10 s.",
  },
  runLockWaitSeconds: {
    label: "Wait for another check in progress",
    hint: "How long a check that arrived during another one waits for the one already running to finish.",
  },
  swapSlowNotifySeconds: {
    label: "Slow switch shows in the notice",
    hint: "An urgent switch that took at least this long is mentioned in the notice.",
  },
  autoMode: {
    label: "Decision mode",
    hint: "How cca picks the account in use when nothing forces a switch: the Default way or Balance.",
  },
  notifyOnly: {
    label: "Only tell me, do not switch",
    hint: "Instead of switching, cca tells you which switch it would make and why. No switch is made.",
  },
  "balance.spreadPoints": {
    label: "Difference to switch",
    hint: "Switches when the account in use weighs this much more than the lightest one.",
  },
  "balance.floorPercent": {
    label: "Only balance above",
    hint: "Below this pressure the account in use stays where it is.",
  },
  "balance.weekWeight": {
    label: "Week weight",
    hint: "How much the week's use counts in the account's pressure.",
  },
};
