import { Locale } from "../../i18n";
import { type HistoryMessages, historyEn } from "./i18n.en";
import { historyPtBR } from "./i18n.pt-BR";

export type { HistoryMessages };

export function historyMessagesFor(locale: Locale): HistoryMessages {
  return locale === Locale.PtBr ? historyPtBR : historyEn;
}
