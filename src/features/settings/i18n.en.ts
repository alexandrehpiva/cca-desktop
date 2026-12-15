import { autoHelpEn } from "./autoHelp.en";
import { autoUiEn } from "./autoUi.en";
import { notifyUiEn } from "./notifyUi.en";

export const settingsEn = {
  ...autoUiEn,
  ...notifyUiEn,
  upgrade: {
    title: "Update cca to change these settings",
    body: "The installed cca is too old to be configured from this app. Update it, then check again. Your accounts and everything else keep working.",
    action: "Check again",
  },
  loadingTitle: "Reading your settings",
  errorTitle: "Could not read the settings",
  errorBody: {
    "cca-not-installed": "cca was not found on this computer. Install it and try again.",
    "cca-version-unsupported":
      "The installed cca does not fit this version of the app. Update cca and try again.",
    "environment-unavailable": "The place where cca runs is not available right now. Check it and try again.",
    "timed-out": "Reading the settings took too long. Try again.",
    cancelled: "The reading was cancelled.",
    "command-failed": "cca could not read the settings. Try again in a moment.",
    "bad-output": "cca answered in a way this app does not understand. Update both and try again.",
  },
  retry: "Try again",
  sections: {
    auto: {
      title: "Automatic switching",
      intro: "cca can switch to another account by itself when the one in use gets close to its limit.",
    },
    wake: {
      title: "Stopped sessions",
      intro: "What cca does with Claude Code sessions that a usage limit stopped, after a switch.",
    },
    schedule: {
      title: "Background services",
      intro: "The periodic check, the guard and the router run in the background on this computer.",
    },
    policy: {
      title: "Folder policy",
      intro: "Which accounts may be used in each working folder. The first rule that matches a folder wins.",
    },
    appNotices: {
      title: "This app's system notifications",
      intro:
        "What the app itself shows on this computer while it sits in the menu bar or tray. They do not go through WhatsApp or your own program.",
    },
    ccaNotices: {
      title: "Notices from cca",
      intro: "What cca itself tells you about, and where.",
    },
    advanced: {
      title: "Advanced",
      intro: "Fine tuning of automatic switching, for anyone who wants to control every detail.",
    },
  },
  fields: {
    ...autoHelpEn,
    autoSwap: {
      label: "Switch accounts by itself",
      hint: "Without you being there, when the account in use is close to its limit.",
    },
    "wake.mode": {
      label: "After a switch",
      hint: "What to do with sessions that were stopped by a usage limit.",
    },
    "wake.maxSessions": {
      label: "Sessions to handle at once",
      hint: "From {min} to {max}.",
    },
    "wake.prompt": {
      label: "Message sent to a resumed session",
      hint: "Typed into each session cca resumes.",
    },
    "notify.channel": {
      label: "Where cca sends notices",
      hint: "Automatic uses WhatsApp when it is set up, then a system notification.",
    },
    "notify.kinds.swap": {
      label: "A swap was made",
      hint: "cca tells you after it changes the account in use.",
    },
    "notify.kinds.refusal": {
      label: "A swap was refused or failed",
      hint: "cca tells you when it wanted to swap and could not.",
    },
    "notify.kinds.guardPause": {
      label: "The guard paused the automatic swap",
      hint: "After a Claude Code update that cca does not trust yet, and when it resumes.",
    },
    "notify.kinds.alarm": {
      label: "Alarm: something stopped working",
      hint: "Measuring keeps failing or a background service stopped.",
    },
    "notify.dialogTimeoutSeconds": {
      label: "How long the question window waits",
      hint: "From {min} to {max}. It is how long a window asking for your answer stays open before giving up.",
    },
  },
  enums: {
    preferClass: { work: "Work", personal: "Personal" },
    "wake.mode": { off: "Nothing", notify: "Tell me", resume: "Resume them" },
    "notify.channel": {
      auto: "Automatic",
      whatsapp: "WhatsApp only",
      os: "System notification only",
      none: "Nowhere",
    },
  },
  otherSetting: "Other setting",
  readOnly: "This setting cannot be changed here. Current value: {value}.",
  problems: {
    required: "Fill in this field.",
    "not-number": "Enter a number.",
    "not-whole": "Enter a whole number.",
    "too-low": "Use {min} or more.",
    "too-high": "Use {max} or less.",
    "not-allowed": "Pick a value from the list.",
    "too-long": "Use at most {max} characters.",
    "not-step": "Use multiples of {step}, at least {min}.",
    "zero-window": "Use a window of {min} h or more; to not use it, turn the switch off.",
    refused: "cca did not accept this value. Nothing was changed.",
  },
  effects: {
    autoSwap:
      "When you save, you will be asked to confirm. From then on cca switches your Claude Code account by itself, even when you are not around.",
    "wake.mode":
      "When you save, you will be asked to confirm. From then on cca resumes stopped sessions by itself after a switch.",
    "wake.prompt":
      "When you save, you will be asked to confirm. This message is typed into the sessions cca resumes.",
    generic: "When you save, you will be asked to confirm: this gives cca more power to act on its own.",
  },
  save: {
    save: "Save changes",
    saving: "Saving...",
    discard: "Discard",
    unsaved: "You have changes that are not saved.",
    saved: "Settings saved.",
    fixFields: "Some fields need attention. Nothing was saved.",
    partialTitle: "Not everything was applied",
    notConfirmed: "Not confirmed: {names}. They stayed as they were.",
    refused: "cca did not accept: {names}.",
    failed: "cca could not save: {names}. Try again in a moment.",
    dismiss: "Dismiss",
  },
  policy: {
    loading: "Reading the folder policy",
    proposal: "This is the suggestion from cca. Save it to adopt it.",
    defaultTitle: "Folders without a rule",
    defaultHint: "Who may be used in a folder that no rule below covers.",
    rulesTitle: "Rules by folder",
    noRules: "No rules yet: every folder follows the line above.",
    folder: "Folder",
    folderHint: "Use ** to include subfolders and ~ for your personal folder.",
    allowed: "Accounts that may be used",
    classWork: "Work accounts",
    classPersonal: "Personal accounts",
    onlyThese: "Also these accounts: {names}",
    unknownAccount: "an account that no longer exists",
    nobody: "No account may be used in this folder.",
    add: "Add a rule",
    remove: "Remove rule {n}",
    up: "Move rule {n} up",
    down: "Move rule {n} down",
    ruleNumber: "Rule {n}",
    save: "Save policy",
    saving: "Saving...",
    saved: "Folder policy saved.",
    folderRequired: "Enter the folder.",
    failedTitle: "Could not save the policy",
    refused: "cca did not accept this policy. Nothing was changed.",
    dismiss: "Dismiss",
    retry: "Try again",
    errorTitle: "Could not read the folder policy",
  },
  schedule: {
    turnOn: "Turn on",
    turnOff: "Remove",
    refresh: "Check again",
    loading: "Checking the background services",
  },
  notices: {
    kinds: {
      "active-changed": {
        label: "The account in use changed",
        hint: "When cca or something else switches the active account.",
      },
      "all-blocked": {
        label: "All accounts are blocked",
        hint: "When every account reaches its limit.",
      },
      "account-returned": {
        label: "An account is back",
        hint: "When a blocked account becomes available again.",
      },
    },
    coveredBy: "cca already tells you about this, so the app does not repeat it.",
    permissionPromptHint: "The system will ask for permission when you turn a notice on.",
    permissionDeniedTitle: "Notifications are blocked",
    permissionDenied: "Allow notifications for this app in the system settings to receive these notices.",
    saved: "Saved.",
    failed: "Could not save this choice. Try again.",
    loading: "Reading the notice settings",
    unavailable: "Notices are not available right now.",
    note: "A notice is shown only while the app is not in front. The same event is never announced twice.",
  },
};

export type SettingsMessages = typeof settingsEn;
