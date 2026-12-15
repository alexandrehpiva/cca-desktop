import { Locale } from "../../i18n";
import { type AutoSwapMessages, autoSwapEn } from "./i18n.en";
import { autoSwapPtBR } from "./i18n.pt-BR";

export type { AutoSwapMessages };

export function autoSwapMessagesFor(locale: Locale): AutoSwapMessages {
  return locale === Locale.PtBr ? autoSwapPtBR : autoSwapEn;
}
