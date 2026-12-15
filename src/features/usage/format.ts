import type { Locale } from "../../i18n";

/** Troca `{nome}` pelo valor. Texto de tela fica no catálogo; aqui só entram os números e nomes. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

export function formatTokens(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** Forma curta (1,2 mi) para os cartões e o gráfico; a tabela mostra o número inteiro. */
export function formatCompact(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function formatUsd(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(value);
}

export function formatDay(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00.000Z`),
  );
}

export function formatDate(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00.000Z`),
  );
}

/** Dia do calendário local no formato `AAAA-MM-DD`. */
export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(day: string, days: number): string {
  const shifted = new Date(Date.parse(`${day}T00:00:00.000Z`) + days * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

/** Todos os dias de `from` a `to`, inclusive. */
export function daysInRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day);
  return days;
}

/** Percentual de 0 a 100 na forma da língua (58,4% ou 58.4%). */
export function formatPercent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(value / 100);
}
