export const Tone = { Ok: "ok", Warn: "warn", Danger: "danger" } as const;
export type Tone = (typeof Tone)[keyof typeof Tone];

export const WARN_FROM_PERCENT = 70;
export const DANGER_FROM_PERCENT = 90;

/** Cor do medidor por faixa de uso. O número e o texto continuam na tela: a cor nunca é a única pista. */
export function toneForPercent(percent: number): Tone {
  if (percent >= DANGER_FROM_PERCENT) return Tone.Danger;
  if (percent >= WARN_FROM_PERCENT) return Tone.Warn;
  return Tone.Ok;
}

export function clampPercent(percent: number): number {
  if (Number.isNaN(percent)) return 0;
  return Math.min(100, Math.max(0, percent));
}
