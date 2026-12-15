/** Horários e idades em linguagem de gente, na língua e no fuso do computador. */
import type { Locale } from "../../i18n";

function sameDay(a: Date, b: Date, timeZone: string | undefined): boolean {
  const key = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      date,
    );
  return key(a) === key(b);
}

/** Hoje: só a hora ("15:00"); outro dia: dia da semana e hora ("ter., 09:00"). */
export function formatMoment(moment: Date, now: Date, locale: Locale, timeZone?: string): string {
  const today = sameDay(moment, now, timeZone);
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    ...(today ? {} : { weekday: "short" }),
  }).format(moment);
}

/** "há 12 min", "há 3 h", "há 2 dias" (e o equivalente em inglês). */
export function formatAge(minutes: number, locale: Locale): string {
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" });
  const text =
    minutes < 60
      ? formatter.format(-minutes, "minute")
      : minutes < 60 * 24
        ? formatter.format(-Math.floor(minutes / 60), "hour")
        : formatter.format(-Math.floor(minutes / (60 * 24)), "day");
  // Algumas línguas abreviam com ponto final ("min."); a frase que usa a idade põe o seu próprio.
  return text.replace(/\.$/, "");
}

export function fill(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}
