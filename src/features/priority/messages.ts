import { knownEndReason } from "../../contracts/priority";
import { Locale } from "../../i18n";
import { type PriorityMessages, priorityEn } from "./i18n.en";
import { priorityPtBR } from "./i18n.pt-BR";

export type { PriorityMessages };

export function priorityMessagesFor(locale: Locale): PriorityMessages {
  return locale === Locale.PtBr ? priorityPtBR : priorityEn;
}

/** O motivo do fim em frase; um motivo que o app não conhece cai no texto geral. */
export function endReasonText(messages: PriorityMessages, reason: string): string {
  const known = knownEndReason(reason);
  return known === null ? messages.ended.unknown : messages.ended[known];
}
