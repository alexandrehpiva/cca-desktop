import { cx } from "./cx";
import { clampPercent, toneForPercent } from "./tone";

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface GaugeProps {
  readonly label: string;
  readonly percent: number | null;
  readonly unmeasuredText: string;
  /** Legenda curta sob o número, por exemplo "5 h". */
  readonly caption?: string;
  readonly size?: "sm" | "md" | "lg";
  /** Brilho suave: marca o anel da conta em uso. */
  readonly glow?: boolean;
}

/** Anel de uso. É o elemento de assinatura do app: o painel, a bandeja e o consumo usam o mesmo. */
export function Gauge({ label, percent, unmeasuredText, caption, size = "md", glow = false }: GaugeProps) {
  const value = percent === null ? null : clampPercent(percent);
  const shown = value === null ? unmeasuredText : `${Math.round(value)}%`;
  return (
    <div
      className={cx(
        "ui-gauge",
        size !== "md" && `ui-gauge--${size}`,
        glow && value !== null && "ui-gauge--glow",
      )}
      data-tone={value === null ? undefined : toneForPercent(value)}
    >
      {value === null ? (
        <span className="sr-only">{`${label}: ${shown}`}</span>
      ) : (
        <meter className="sr-only" aria-label={label} min={0} max={100} value={value} />
      )}
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle
          className={cx("ui-gauge__track", value === null && "ui-gauge__track--empty")}
          cx="50"
          cy="50"
          r={RADIUS}
        />
        {value !== null && value > 0 && (
          <circle
            className="ui-gauge__arc"
            cx="50"
            cy="50"
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - value / 100)}
          />
        )}
      </svg>
      <span className="ui-gauge__center" aria-hidden="true">
        <span className="ui-gauge__value">{value === null ? "–" : shown}</span>
        {caption !== undefined && <span className="ui-gauge__caption">{caption}</span>}
      </span>
    </div>
  );
}
