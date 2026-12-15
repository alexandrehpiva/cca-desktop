import type { HealthReason } from "./model";

interface ReasonText {
  /** O que está acontecendo. `{age}` e `{version}` entram quando o cca informa. */
  readonly why: string;
  /** O que a pessoa pode fazer; nulo quando não há nada a fazer. */
  readonly todo: string | null;
}

export const healthEn = {
  heading: "Health",
  allGood: "Everything is running",
  needsAttention: "Something needs attention",
  loading: "Checking the background services",
  refresh: "Check again",
  names: {
    auto: "Periodic check",
    guard: "Guard",
    router: "Router",
  },
  about: {
    auto: "Measures your accounts and switches by itself when needed.",
    guard: "Checks Claude Code and pauses automatic switching if something breaks.",
    router:
      "Optional. When Claude Code hits a usage limit, it records the block on the account that made the request, even if the account in use has changed since.",
  },
  states: {
    running: "Running",
    stopped: "Stopped",
    paused: "Paused",
    off: "Off",
    unknown: "Unknown",
  },
  reasons: {
    "schedule-running": {
      why: "Last measured and decided {age}.",
      todo: null,
    },
    "schedule-never-ran": {
      why: "There is no record of it running yet. Without it, automatic switching does not happen.",
      todo: "Turn the periodic check on so cca can measure and switch by itself.",
    },
    "schedule-silent": {
      why: "No sign of life since {age}: the periodic check stopped or got stuck.",
      todo: "Turn it on again. Switching by hand on the Accounts screen still works.",
    },
    "guard-free": {
      why: "Automatic switching is free to run. Claude Code was last checked {age}.",
      todo: null,
    },
    "guard-never-checked": {
      why: "The guard has not checked Claude Code yet.",
      todo: "Turn the guard on so a Claude Code update cannot break switching unnoticed.",
    },
    "guard-last-check-failed": {
      why: "The last Claude Code check, {age}, did not pass.",
      todo: "Switch by hand on the Accounts screen meanwhile. cca tries to fix itself.",
    },
    "guard-paused-mark-missing": {
      why: "Automatic switching is paused: Claude Code {version} changed something cca relies on.",
      todo: "Switch by hand on the Accounts screen meanwhile. cca tries to fix itself; updating cca may help.",
    },
    "guard-paused-lab-failed": {
      why: "Automatic switching is paused: the safety test of Claude Code {version} failed.",
      todo: "Switch by hand on the Accounts screen meanwhile. cca tries to fix itself; updating cca may help.",
    },
    "guard-paused-unreadable": {
      why: "Automatic switching is paused: the installed Claude Code could not be read.",
      todo: "Check that Claude Code is installed and opens. Switching by hand still works.",
    },
    "guard-paused-incoherent-slot": {
      why: "Automatic switching is paused: the current login is inconsistent (a credential without an identity, or the reverse).",
      todo: "Open Claude Code and sign in again, then check here. Switching by hand is blocked until then.",
    },
    "guard-paused-other": {
      why: "Automatic switching is paused by the guard since {age}.",
      todo: "Switch by hand on the Accounts screen meanwhile. cca tries to fix itself.",
    },
    "guard-watch-stopped": {
      why: "The guard noticed that the periodic check stopped.",
      todo: "Turn the periodic check on again.",
    },
    "guard-watch-hung": {
      why: "The guard noticed that the periodic check is stuck.",
      todo: "Turn the periodic check on again.",
    },
    "guard-watch-not-measuring": {
      why: "The periodic check is running but is not measuring your accounts.",
      todo: "Turn the periodic check on again.",
    },
    "router-up": {
      why: "Running: Claude Code goes through it.",
      todo: null,
    },
    "router-not-in-use": {
      why: "Not in use. It is optional.",
      todo: null,
    },
    "router-down": {
      why: "It is set up but stopped.",
      todo: "Turn the router on again.",
    },
    "router-down-pointed": {
      why: "Claude Code is set to use the router, but it is stopped: your conversations may fail.",
      todo: "Turn the router on again now.",
    },
    "read-failed": {
      why: "cca did not answer about this one.",
      todo: "Check again in a moment.",
    },
  } satisfies Record<HealthReason, ReasonText>,
  reactivate: {
    auto: "Turn the periodic check on",
    guard: "Turn the guard on",
    router: "Turn the router on",
    dialogTitle: "Change a background service",
    dialogOn: "cca will set up {name} to run in the background on this computer.",
    dialogOff: "cca will remove {name} from the background on this computer.",
    confirm: "Continue",
    cancel: "Cancel",
    close: "Close",
    working: "Working...",
    doneOn: "{name} is on.",
    doneOff: "{name} was removed.",
    failedTitle: "Could not change {name}",
    failed: "cca could not do it. Check again in a moment.",
    unsupportedTitle: "Update cca to change this",
    unsupported: "The installed cca cannot set up background services from here yet.",
    dismiss: "Dismiss",
  },
  errors: {
    "cca-not-installed": "cca was not found on this computer.",
    "cca-version-unsupported": "The installed cca does not fit this version of the app. Update cca.",
    "environment-unavailable": "The place where cca runs is not available right now.",
    "timed-out": "cca took too long to answer.",
    cancelled: "It was cancelled.",
    "command-failed": "cca could not do it. Try again in a moment.",
    "bad-output": "cca answered in a way this app does not understand. Update both.",
  },
};

export type HealthMessages = typeof healthEn;
