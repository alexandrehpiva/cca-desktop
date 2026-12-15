import { Locale } from "../../i18n";
import { type StatusMessages, statusEn } from "./i18n.en";
import { statusPtBR } from "./i18n.pt-BR";

export type { StatusMessages };

export function statusMessagesFor(locale: Locale): StatusMessages {
  return locale === Locale.PtBr ? statusPtBR : statusEn;
}

/** Plural pelas regras da língua (`count_one`, `count_other`). */
export function countText(messages: StatusMessages, locale: Locale, count: number): string {
  const rule = new Intl.PluralRules(locale).select(count);
  const template = rule === "one" ? messages.summary.count_one : messages.summary.count_other;
  return template.replace("{count}", String(count));
}

/** Plural do total: quantas contas entraram na média, de quantas. */
export function countedText(
  messages: StatusMessages,
  locale: Locale,
  counted: number,
  count: number,
): string {
  const rule = new Intl.PluralRules(locale).select(count);
  const template = rule === "one" ? messages.capacity.counted_one : messages.capacity.counted_other;
  return template.replace("{counted}", String(counted)).replace("{count}", String(count));
}
