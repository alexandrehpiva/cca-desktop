import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

export const ButtonVariant = {
  Primary: "primary",
  Secondary: "secondary",
  Ghost: "ghost",
  Danger: "danger",
} as const;
export type ButtonVariant = (typeof ButtonVariant)[keyof typeof ButtonVariant];

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  readonly variant?: ButtonVariant;
  readonly size?: "md" | "sm";
  readonly icon?: IconName;
  /** Mostra o andamento e impede novo clique; o botão continua focável e anuncia `aria-busy`. */
  readonly loading?: boolean;
  /** Para levar o foco ao botão certo ao abrir um diálogo. */
  readonly ref?: Ref<HTMLButtonElement>;
  readonly children: ReactNode;
}

export function Button({
  variant = ButtonVariant.Secondary,
  size = "md",
  icon,
  loading = false,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx("ui-button", `ui-button--${variant}`, size === "sm" && "ui-button--sm")}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
    >
      {loading ? <Spinner /> : icon !== undefined && <Icon name={icon} />}
      {children}
    </button>
  );
}

interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "aria-label"> {
  readonly icon: IconName;
  /** Obrigatório: botão só com ícone precisa de nome para leitor de tela e dica ao passar o mouse. */
  readonly label: string;
  readonly pressed?: boolean;
  readonly size?: "md" | "sm";
}

export function IconButton({ icon, label, pressed, size = "md", ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx("ui-icon-button", size === "sm" && "ui-icon-button--sm")}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
    >
      <Icon name={icon} />
    </button>
  );
}
