import type { Locale } from "../../i18n";
import { formatCompact, formatDay } from "./format";

export interface ChartSeries {
  readonly key: string;
  readonly label: string;
}

const WIDTH = 720;
const HEIGHT = 220;
const LEFT = 48;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 26;
const BAR_SHARE = 0.72;
const TICKS = 3;

/** Teto "redondo" do eixo (1, 2, 5 vezes uma potência de 10) que cobre o maior valor. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) if (step * magnitude >= value) return step * magnitude;
  return 10 * magnitude;
}

/**
 * Barras empilhadas por dia, em SVG próprio. É um resumo visual: os números exatos estão nas tabelas ao lado, que
 * são a alternativa em texto para leitor de tela. Por isso o desenho tem nome e descrição, mas não é navegável.
 */
export function StackedBars({
  days,
  series,
  values,
  locale,
  description,
}: {
  readonly days: readonly string[];
  readonly series: readonly ChartSeries[];
  /** `values[dia][série]`, na mesma ordem de `days` e `series`. */
  readonly values: readonly (readonly number[])[];
  readonly locale: Locale;
  readonly description: string;
}) {
  const totals = values.map((parts) => parts.reduce((sum, part) => sum + part, 0));
  const ceiling = niceCeiling(Math.max(0, ...totals));
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const slot = plotWidth / Math.max(days.length, 1);
  const barWidth = Math.max(1, slot * BAR_SHARE);
  const y = (value: number) => TOP + plotHeight - (value / ceiling) * plotHeight;
  const labelAt = new Set([0, Math.floor((days.length - 1) / 2), days.length - 1]);

  return (
    <svg className="usage-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={description}>
      <title>{description}</title>
      {Array.from({ length: TICKS + 1 }, (_, index) => {
        const tick = (ceiling / TICKS) * index;
        return (
          <g key={tick}>
            <line className="usage-chart__grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} />
            <text
              className="usage-chart__tick"
              x={LEFT - 6}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {formatCompact(tick, locale)}
            </text>
          </g>
        );
      })}
      {days.map((day, dayIndex) => {
        const x = LEFT + slot * dayIndex + (slot - barWidth) / 2;
        let stacked = 0;
        return (
          <g key={day}>
            {series.map((item, seriesIndex) => {
              const value = values[dayIndex]?.[seriesIndex] ?? 0;
              const top = y(stacked + value);
              const height = y(stacked) - top;
              stacked += value;
              return value > 0 ? (
                <rect
                  key={item.key}
                  className={`usage-chart__bar usage-chart__bar--${item.key}`}
                  x={x}
                  y={top}
                  width={barWidth}
                  height={height}
                />
              ) : null;
            })}
            {labelAt.has(dayIndex) && (
              <text
                className="usage-chart__tick"
                x={x + barWidth / 2}
                y={HEIGHT - 8}
                textAnchor={dayIndex === 0 ? "start" : dayIndex === days.length - 1 ? "end" : "middle"}
              >
                {formatDay(day, locale)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
