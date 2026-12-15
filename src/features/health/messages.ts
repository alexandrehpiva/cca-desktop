import { Locale } from "../../i18n";
import { type HealthMessages, healthEn } from "./i18n.en";
import { healthPtBR } from "./i18n.pt-BR";

export type { HealthMessages };

export function healthMessagesFor(locale: Locale): HealthMessages {
  return locale === Locale.PtBr ? healthPtBR : healthEn;
}

/** Texto de um erro do cca: o código do cca quando há tradução; senão, o tipo do erro. */
export function errorText(messages: HealthMessages, code: string): string {
  const known = messages.errors as Readonly<Record<string, string>>;
  return known[code] ?? messages.errors["command-failed"];
}
