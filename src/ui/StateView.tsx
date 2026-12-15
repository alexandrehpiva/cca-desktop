import type { ReactNode } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

export const StateKind = { Empty: "empty", Loading: "loading", Error: "error" } as const;
export type StateKind = (typeof StateKind)[keyof typeof StateKind];

/**
 * Tela sem dados. Vazio convida a agir, carregando mostra andamento, erro diz o que houve e como seguir.
 * Nenhum dos três mostra número: o que não foi medido não aparece.
 */
export function StateView({
  kind,
  icon,
  title,
  children,
  action,
  loadingLabel,
}: {
  readonly kind: StateKind;
  readonly icon?: IconName;
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  /** Nome acessível do andamento quando `kind` é `loading`. */
  readonly loadingLabel?: string;
}) {
  return (
    <section
      className={cx("ui-state", kind === StateKind.Error && "ui-state--error")}
      role={kind === StateKind.Error ? "alert" : undefined}
      aria-busy={kind === StateKind.Loading || undefined}
    >
      <div className="ui-state__art">
        {kind === StateKind.Loading ? (
          <Spinner label={loadingLabel ?? title} />
        ) : (
          <Icon name={kind === StateKind.Error ? "alert" : (icon ?? "info")} />
        )}
      </div>
      <h2 className="ui-state__title">{title}</h2>
      {children !== undefined && <p className="ui-state__body">{children}</p>}
      {action !== undefined && <div className="ui-state__action">{action}</div>}
    </section>
  );
}
