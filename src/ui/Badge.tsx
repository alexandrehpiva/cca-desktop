import type { ReactNode } from "react";
import { cx } from "./cx";

export const BadgeTone = {
  Neutral: "neutral",
  Accent: "accent",
  Success: "success",
  Warning: "warning",
  Danger: "danger",
} as const;
export type BadgeTone = (typeof BadgeTone)[keyof typeof BadgeTone];

/** Selo de estado. Sempre leva texto: o ponto e a cor só reforçam. */
export function Badge({
  tone = BadgeTone.Neutral,
  dot = false,
  children,
}: {
  readonly tone?: BadgeTone;
  readonly dot?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <span className={cx("ui-badge", tone !== BadgeTone.Neutral && `ui-badge--${tone}`)}>
      {dot && <span className="ui-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
