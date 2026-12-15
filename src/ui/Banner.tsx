import type { ReactNode } from "react";
import { IconButton } from "./Button";
import { Icon, type IconName } from "./Icon";

export const BannerTone = { Info: "info", Success: "success", Warning: "warning", Danger: "danger" } as const;
export type BannerTone = (typeof BannerTone)[keyof typeof BannerTone];

const ICONS: Record<BannerTone, IconName> = {
  info: "info",
  success: "check",
  warning: "alert",
  danger: "alert",
};

/** Aviso em linha. Erros e avisos usam `role="alert"`; informação e sucesso, `role="status"`. */
export function Banner({
  tone = BannerTone.Info,
  title,
  children,
  onDismiss,
  dismissLabel,
}: {
  readonly tone?: BannerTone;
  readonly title?: string;
  readonly children: ReactNode;
  readonly onDismiss?: () => void;
  /** Obrigatório quando há `onDismiss`. */
  readonly dismissLabel?: string;
}) {
  const urgent = tone === BannerTone.Warning || tone === BannerTone.Danger;
  return (
    <div className={`ui-banner ui-banner--${tone}`} role={urgent ? "alert" : "status"}>
      <Icon className="ui-banner__icon" name={ICONS[tone]} />
      <div className="ui-banner__body">
        {title !== undefined && <span className="ui-banner__title">{title}</span>}
        <span>{children}</span>
      </div>
      {onDismiss !== undefined && dismissLabel !== undefined && (
        <IconButton icon="close" label={dismissLabel} size="sm" onClick={onDismiss} />
      )}
    </div>
  );
}
