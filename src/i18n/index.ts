import { en, type Messages } from "./en";
import { ptBR } from "./pt-BR";

export const Locale = { En: "en", PtBr: "pt-BR" } as const;
export type Locale = (typeof Locale)[keyof typeof Locale];

const CATALOG: Readonly<Record<Locale, Messages>> = { [Locale.En]: en, [Locale.PtBr]: ptBR };

/** Primeira língua preferida que o app fala; sem nenhuma, inglês. */
export function resolveLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const language = tag.toLowerCase().split("-")[0];
    if (language === "pt") return Locale.PtBr;
    if (language === "en") return Locale.En;
  }
  return Locale.En;
}

export function messagesFor(locale: Locale): Messages {
  return CATALOG[locale];
}

export type { Messages };
