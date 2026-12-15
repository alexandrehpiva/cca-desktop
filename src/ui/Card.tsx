import type { ElementType, ReactNode } from "react";
import { cx } from "./cx";

export function Card({
  as: Tag = "div",
  padded = true,
  children,
  ...rest
}: {
  readonly as?: ElementType;
  readonly padded?: boolean;
  readonly children: ReactNode;
  readonly "aria-labelledby"?: string;
}) {
  return (
    <Tag {...rest} className={cx("ui-card", padded && "ui-card--padded")}>
      {children}
    </Tag>
  );
}
