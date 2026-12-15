/**
 * Como a pessoa confirma uma ação sensível. O cca anuncia o método no pedido (`method`); cada método é uma peça
 * que sabe obter o consentimento e devolve só sim ou não. Hoje existe o botão; a biometria entra como outra peça
 * nesta lista, sem mexer no diálogo, no fluxo nem no nativo além de aceitar o nome do método.
 */
import type { ComponentType, Ref } from "react";
import type { ConfirmRequired } from "../../contracts/accounts";
import { Button, ButtonVariant } from "../../ui";
import type { AccountsMessages } from "./messages";

export interface ConfirmationControlsProps {
  readonly request: ConfirmRequired;
  readonly messages: AccountsMessages;
  /** O prazo do pedido acabou: não dá mais para aprovar. */
  readonly expired: boolean;
  readonly onDecide: (approve: boolean) => void;
  /** O primeiro foco do diálogo vai para quem recusa: um Enter solto nunca aprova. */
  readonly initialFocus: Ref<HTMLButtonElement>;
}

export interface ConfirmationMethod {
  /** O valor que o cca informa em `method`. */
  readonly id: string;
  readonly Controls: ComponentType<ConfirmationControlsProps>;
}

function ButtonControls({ messages, expired, onDecide, initialFocus }: ConfirmationControlsProps) {
  return (
    <>
      <Button ref={initialFocus} onClick={() => onDecide(false)}>
        {messages.confirm.cancel}
      </Button>
      <Button variant={ButtonVariant.Primary} disabled={expired} onClick={() => onDecide(true)}>
        {messages.confirm.confirm}
      </Button>
    </>
  );
}

export const buttonMethod: ConfirmationMethod = { id: "button", Controls: ButtonControls };

const METHODS: readonly ConfirmationMethod[] = [buttonMethod];

export function findConfirmationMethod(id: string): ConfirmationMethod | undefined {
  return METHODS.find((method) => method.id === id);
}
