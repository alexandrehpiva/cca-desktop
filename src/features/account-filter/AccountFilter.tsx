import type { Messages } from "../../i18n";
import { MultiSelect, type MultiSelectOption } from "../../ui";

/** Filtro de contas com o texto do app; a tela entrega as opções e guarda a escolha. */
export function AccountFilter({
  messages,
  options,
  value,
  onChange,
}: {
  readonly messages: Messages["accountFilter"];
  readonly options: readonly MultiSelectOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
}) {
  return <MultiSelect labels={messages} options={options} value={value} onChange={onChange} />;
}
