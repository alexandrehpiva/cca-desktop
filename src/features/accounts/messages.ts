import { Locale } from "../../i18n";
import { type AccountsMessages, accountsEn } from "./i18n.en";
import { accountsPtBR } from "./i18n.pt-BR";
import { labelProblem } from "./model";

export type { AccountsMessages };

export function accountsMessagesFor(locale: Locale): AccountsMessages {
  return locale === Locale.PtBr ? accountsPtBR : accountsEn;
}

/** O código estável do cca vira texto; um código que o app não conhece cai na frase geral. */
export function refusalText(messages: AccountsMessages, code: string | null): string {
  const known = messages.refusal as Readonly<Record<string, string>>;
  return (code === null ? undefined : known[code]) ?? messages.refusal.fallback;
}

/** O que está errado no nome digitado, ou nada quando serve. */
export function labelProblemText(messages: AccountsMessages, label: string): string | undefined {
  switch (labelProblem(label)) {
    case "required":
      return messages.add.nameRequired;
    case "too-long":
      return messages.add.nameTooLong;
    case "dash":
      return messages.add.nameDash;
    default:
      return undefined;
  }
}
