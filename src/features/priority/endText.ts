import type { Locale } from "../../i18n";
import { fill } from "../status/format";
import type { PriorityMessages } from "./messages";
import { endDay, MINUTE_MS } from "./model";

function clock(moment: Date, locale: Locale, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(moment);
}

/** O horário de hoje no fuso da pessoa, só a hora ("14:02"). */
export function clockText(moment: Date, locale: Locale, timeZone: string | undefined): string {
  return clock(moment, locale, timeZone);
}

/** "Termina às 19:02 de hoje": o fim de uma prioridade que começa em `now` e dura `minutes`. */
export function endsText(
  messages: PriorityMessages,
  minutes: number,
  now: number,
  locale: Locale,
  timeZone: string | undefined,
): string {
  const end = new Date(now + minutes * MINUTE_MS);
  const time = clock(end, locale, timeZone);
  switch (endDay(end, new Date(now), timeZone)) {
    case "today":
      return fill(messages.dialog.endsToday, { time });
    case "tomorrow":
      return fill(messages.dialog.endsTomorrow, { time });
    default:
      return fill(messages.dialog.endsLater, {
        day: new Intl.DateTimeFormat(locale, { timeZone, weekday: "long" }).format(end),
        time,
      });
  }
}
