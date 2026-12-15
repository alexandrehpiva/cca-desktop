import { clampPercent, toneForPercent } from "./tone";

interface MeterProps {
  /** Nome do que se mede, por exemplo "Janela de 5 horas". */
  readonly label: string;
  /** Percentual de 0 a 100; `null` quando não há medida (nunca um número inventado). */
  readonly percent: number | null;
  /** Texto exibido no lugar do número quando não há medida. */
  readonly unmeasuredText: string;
  /** Detalhe abaixo, por exemplo quando a janela renova. */
  readonly detail?: string;
}

/** Barra de uso. A semântica vem do elemento nativo <meter> (só para leitor de tela); a barra desenhada é decorativa. */
export function Meter({ label, percent, unmeasuredText, detail }: MeterProps) {
  const value = percent === null ? null : clampPercent(percent);
  const shown = value === null ? unmeasuredText : `${Math.round(value)}%`;
  return (
    <div className="ui-meter">
      <div className="ui-meter__head">
        <span>{label}</span>
        <span className="ui-meter__value">{shown}</span>
      </div>
      {value !== null && <meter className="sr-only" aria-label={label} min={0} max={100} value={value} />}
      <div
        className={value === null ? "ui-meter__track ui-meter__track--empty" : "ui-meter__track"}
        aria-hidden="true"
      >
        {value !== null && (
          <div className="ui-meter__fill" data-tone={toneForPercent(value)} style={{ width: `${value}%` }} />
        )}
      </div>
      {detail !== undefined && <span className="ui-meter__head">{detail}</span>}
    </div>
  );
}
