import { Locale } from "../../i18n";
import { type SettingsMessages, settingsEn } from "./i18n.en";
import { settingsPtBR } from "./i18n.pt-BR";

export type { SettingsMessages };

export function settingsMessagesFor(locale: Locale): SettingsMessages {
  return locale === Locale.PtBr ? settingsPtBR : settingsEn;
}
