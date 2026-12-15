import { type InputHTMLAttributes, useId } from "react";

/** Interruptor de ligar e desligar. Controlado: o estado mora em quem usa, o que obriga a mostrar o efeito. */
export function Switch({
  label,
  hint,
  checked,
  onChange,
  ...rest
}: {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "type" | "role" | "id" | "children" | "checked" | "onChange"
>) {
  const id = useId();
  return (
    <label className="ui-switch" htmlFor={id}>
      <span className="ui-switch__label">{label}</span>
      <input
        {...rest}
        id={id}
        type="checkbox"
        role="switch"
        className="sr-only"
        checked={checked}
        aria-checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
      />
      <span className="ui-switch__track" aria-hidden="true" />
      {hint !== undefined && (
        <span className="ui-switch__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </label>
  );
}
