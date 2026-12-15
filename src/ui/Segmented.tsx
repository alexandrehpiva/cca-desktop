import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "./Icon";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconName;
}

/** Escolha de uma opção entre poucas. Usa rádios nativos: setas, foco e leitor de tela funcionam sem código extra. */
export function Segmented<T extends string>({
  legend,
  options,
  value,
  onChange,
  iconOnly = false,
}: {
  readonly legend: ReactNode;
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Só o ícone fica visível; o rótulo segue como nome acessível e dica. Exige `icon` em todas as opções. */
  readonly iconOnly?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="ui-segmented">
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label
          className="ui-segmented__option"
          key={option.value}
          title={iconOnly ? option.label : undefined}
        >
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>
            {option.icon !== undefined && <Icon name={option.icon} />}
            {iconOnly ? <span className="sr-only">{option.label}</span> : option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
