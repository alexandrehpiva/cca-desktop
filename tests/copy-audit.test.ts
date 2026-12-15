import { describe, expect, it } from "vitest";
import { accountsMessagesFor } from "../src/features/accounts/messages";
import { autoSwapMessagesFor } from "../src/features/autoswap/messages";
import { healthMessagesFor } from "../src/features/health/messages";
import { historyMessagesFor } from "../src/features/history/messages";
import { priorityMessagesFor } from "../src/features/priority/messages";
import { settingsMessagesFor } from "../src/features/settings/messages";
import { statusMessagesFor } from "../src/features/status/messages";
import { Locale, messagesFor } from "../src/i18n";

/** Cada texto que a pessoa pode ler, com o caminho dele, em um idioma. */
function everyText(locale: Locale): [string, string][] {
  const flatten = (node: object, prefix: string): [string, string][] =>
    Object.entries(node).flatMap(([key, value]) => {
      if (typeof value === "string") return [[`${prefix}${key}`, value]];
      return value === null || typeof value !== "object" ? [] : flatten(value, `${prefix}${key}.`);
    });
  return [
    ...flatten(messagesFor(locale), "app."),
    ...flatten(accountsMessagesFor(locale), "accounts."),
    ...flatten(autoSwapMessagesFor(locale), "autoswap."),
    ...flatten(healthMessagesFor(locale), "health."),
    ...flatten(historyMessagesFor(locale), "history."),
    ...flatten(priorityMessagesFor(locale), "priority."),
    ...flatten(settingsMessagesFor(locale), "settings."),
    ...flatten(statusMessagesFor(locale), "status."),
  ];
}

/** Bastidor: nome de arquivo ou de ajuste interno, jargão de implementação e história de desenvolvimento. */
const BACKSTAGE = new RegExp(
  [
    "\\.json\\b",
    "settings\\.json",
    "\\bqueima\\b",
    "\\bcolheita\\b",
    "\\brel[ée]\\b",
    "\\bharvest",
    "\\bburn",
    "\\brunway\\b",
    "\\btick\\b",
    "\\bhook\\b",
    "\\bwake\\b",
    "\\bgateway\\b",
    "\\bMCP\\b",
    "StopFailure",
    "\\bslot\\b",
    "algoritmo de hoje",
    "sem mudança",
    "today's",
    "no change\\b",
    "\\bno modelo\\b",
    "\\bin the model\\b",
    "\\bo plano\\b",
    "\\bo PDF\\b",
    "\\bnovo padrão\\b",
    "\\bnew default\\b",
    "Nome técnico",
    "Technical name",
  ].join("|"),
  "i",
);
/** Um nome de campo em camelCase, como weekExpiryEnabled (diferencia maiúsculas). */
const FIELD_NAME = /\b[a-z]+[A-Z][A-Za-z]+\b/;

describe("product copy has no backstage", () => {
  it.each([Locale.PtBr, Locale.En])(
    "given every visible text in %s, when scanned, then none names a file, a field, a tool or the history of the build",
    (locale) => {
      const hits = everyText(locale).filter(([, text]) => {
        const shown = text.replace(/\{[A-Za-z]+\}/g, "");
        return BACKSTAGE.test(shown) || FIELD_NAME.test(shown);
      });

      expect(hits).toEqual([]);
    },
  );
});
