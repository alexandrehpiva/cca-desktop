/** Texts of the automatic swap part of the settings: sections, modes, week window, manual choice, preview. */
export const autoUiEn = {
  autoSections: {
    mode: { title: "Mode", intro: "How the automatic swap decides. Every mode can be adjusted below." },
    leave: {
      title: "When to leave the account in use",
      intro: "What makes cca move away from the account you are using.",
    },
    destination: { title: "Where to go", intro: "How cca picks the account that comes into use." },
    week: {
      title: "The week that is about to expire",
      intro: "Use up what a week still has before it renews.",
    },
    manual: { title: "My manual choice", intro: "What cca does after you switch account yourself." },
    pace: {
      title: "Pace and notices",
      intro: "How often cca checks and how patient it is with a missing measurement.",
    },
  },
  mode: {
    legend: "Mode of the automatic swap",
    labels: {
      default: "Default",
      max: "Use the most",
      cautious: "Cautious",
      balance: "Balance",
      "notify-only": "Only tell me",
      custom: "Custom",
    },
    help: {
      default:
        'Default: stays on the account in use while it has room. When its worst window (the 5 h one or the week) reaches {threshold}%, it moves to another account with room, and only switches again after {interval} min, unless the account blocks or gets close to its limit. If the pace of use says the account would fill in a few minutes, it leaves sooner. If its window is about to renew, it stays until close to the limit, because what is missing comes back by itself. With "Use the week that is about to expire" on, what was about to expire is spent first.',
      max: "Use the most: leaves later and spends more of each account, for someone who works alone and accepts hitting the limit now and then. You can adjust each value below.",
      cautious:
        "Cautious: leaves sooner and anticipates more by the pace of use. For many sessions at the same time. You can adjust each value below.",
      balance:
        "Balance: spreads use across the accounts so they end up with similar use and room in both windows, the 5 h one and the week.",
      "notify-only":
        "Only tell me: does not switch accounts; cca tells you which switch it would make and why.",
      custom: "Custom: the values below are a combination of your own, different from the ready-made modes.",
    },
    chosenNote:
      'Choosing a mode does not change the options under "The week that is about to expire", further down.',
  },
  balance: {
    title: "Balance",
    intro:
      "Moves to the lightest account when the account in use weighs much more than it, so the accounts end up with similar use.",
    weekNote:
      'With "Use the week that is about to expire" on, the account whose week is about to renew is used first, before the others are evened out. Off, the balancing applies to every account.',
  },
  week: {
    switchLabel: "Use the week that is about to expire",
    switchHint: "Uses what is left of the week before it renews.",
    windowLabel: "Window before renewal",
    decrease: "Less {step}",
    increase: "More {step}",
    stepHint: "In steps of {step} h, at least {min} h.",
    shareHint: "{hours} h is {percent}% of the 168 h week.",
    shareWhole: "{hours} h covers the whole 168 h week.",
    infoLarge: "A long window covers a large part of the week, so the account is used sooner and more often.",
    disabledKept: "Disabled while the switch above is off. The value of {hours} h is kept.",
    effectOn:
      "Effect: an account whose week renews within {hours} h and still has room left is used until it blocks; other accounts in that situation are used before the rest.",
    effectOff:
      "Effect: the week that is about to expire gets no special treatment. The account in use leaves at {threshold}%, even with its week about to renew, and the other accounts are picked in the normal order.",
    nearTitle: "Near renewal (applies with the switch on or off)",
    nearFiveHour: "5 h window: if it renews within {minutes} min, the account stays in use up to {ceiling}%.",
    nearWeekLabel: "Week: within",
    nearWeekHint: "If the week that limits renews in this window, the account stays up to {ceiling}%.",
  },
  manual: {
    switchLabel: "Respect my manual switch",
    switchHint:
      "After you switch account, cca does not switch back by itself for this time, unless the account blocks.",
    minutesLabel: "For how long",
    minutesHint: "Only applies with the option above on.",
    offNote: "Off: cca may switch back at any time.",
  },
  fieldMeta: {
    defaultIs: "Default: {value}",
    on: "on",
    off: "off",
    restore: "Restore default",
    units: {
      percent: "%",
      minutes: "min",
      hours: "h",
      seconds: "s",
      ms: "ms",
      points: "points",
      times: "x",
      runs: "checks",
    },
  },
  sim: {
    button: "See the effect with these values",
    running: "Simulating with these values",
    nothingSaved: "This is only a simulation. Nothing was saved.",
    decisionTitle: "What cca would do now",
    fixFirst: "Fix the fields pointed at above before simulating.",
    errorTitle: "Could not simulate now",
    errorUnsupported: "The installed cca cannot simulate yet. Update cca and try again.",
    errorGeneric: "cca could not simulate. Try again in a moment.",
    retry: "Try again",
    actions: {
      swap: "It would switch to {to}.",
      keep: "It would keep {from}.",
      wait: "It would wait: no account fits right now.",
      unknown: "cca did not name an action that can be described here.",
    },
    because: "Why: {reason}",
    reasons: {
      "no-active-account": "There is no account in use right now.",
      "active-not-measured": "The account in use has not been measured yet.",
      "exit-unmeasured":
        "The account in use went unmeasured too many times, so it would leave for a measured one with room.",
      "active-within-limit": "The account in use is within its limit.",
      "active-reserved": "The account in use is reserved and does not leave.",
      "min-interval": "A switch happened a moment ago, so it waits for the minimum interval.",
      "exit-threshold": "The account in use passed the threshold.",
      "exit-blocked": "The account in use is blocked.",
      "exit-ceiling": "The account in use passed the ceiling.",
      "exit-projected": "At the current pace, the account in use would reach its limit in a few minutes.",
      "return-preferred": "It goes back to the preferred class, which has room.",
      "no-candidate": "No other account fits right now.",
      "no-lighter": "No other account is lighter.",
      "stay-near-reset": "A renewal is near, so the account in use stays up to this rule's ceiling.",
      "burn-expiring": "The week of the account in use is about to expire, so it goes on until it blocks.",
      "all-spent": "Every account is spent.",
      "harvest-expiring": "Another account's week is about to expire with room left, so it is used first.",
      "harvest-return":
        "It goes back to the previous account, after using the week that was about to expire.",
      "guard-paused": "The guard paused the automatic swap.",
      "balance-spread":
        "The account in use weighs much more than the lightest one, so Balance moves to the lightest.",
      "priority-hold": "A priority is holding this account.",
      "priority-enter": "It moves to the prioritized account.",
      "priority-return": "The 5 h window of the prioritized account reopened, so it goes back to it.",
      "priority-ended": "The priority is over.",
      "priority-blocked-by-folder": "The folder policy does not allow the prioritized account here.",
      "manual-swap-respected": "You switched accounts a moment ago, so the account stays in use for a while.",
      unknown: "cca decided for a reason that cannot be detailed here.",
    },
  },
};

export type AutoUiMessages = typeof autoUiEn;
