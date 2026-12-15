import { AccountState } from "../../contracts/status";
import { Button, ButtonVariant } from "../../ui";
import { PriorityButton, PriorityButtonHint } from "../priority";
import type { AccountReading } from "../status";
import { useAccountActions } from "./context";

/** Só se troca para uma conta que não está em uso e tem folga (ou ainda não foi medida). */
function canSwitchTo(reading: AccountReading): boolean {
  return (
    !reading.active && (reading.state === AccountState.Available || reading.state === AccountState.Unmeasured)
  );
}

/**
 * Na linha da lista compacta (painel da bandeja): o mesmo "Usar" do cartão, em versão curta. Chama a mesma
 * `swapTo` do quadro das contas, então a confirmação, o andamento, o erro e o "Desfazer" são os da tela Contas.
 */
export function RowAction({ reading }: { readonly reading: AccountReading }) {
  const actions = useAccountActions();
  if (!canSwitchTo(reading)) return null;
  const { messages } = actions;
  return (
    <Button
      size="sm"
      variant={ButtonVariant.Primary}
      disabled={actions.busy || !actions.supports({ kind: "swap", id: reading.id })}
      aria-label={`${messages.actions.use}: ${reading.name}`}
      onClick={() => actions.swapTo(reading)}
    >
      {messages.actions.useShort}
    </Button>
  );
}

/** No pé de cada cartão: usar a conta (quando há folga), entrar de novo (quando falta o login) e gerenciar. */
export function CardActions({ reading }: { readonly reading: AccountReading }) {
  const actions = useAccountActions();
  const { messages } = actions;
  const canSwitch = canSwitchTo(reading);
  const needsLogin =
    reading.state === AccountState.NoLogin || reading.state === AccountState.IdentityMismatch;
  const swapDisabled = actions.busy || !actions.supports({ kind: "swap", id: reading.id });
  const loginDisabled =
    actions.busy ||
    !actions.supports({ kind: "add", id: reading.id, label: null, class: null, replace: true });

  return (
    <>
      <div className="accounts-actions">
        {canSwitch && (
          <Button
            size="sm"
            variant={ButtonVariant.Primary}
            icon="bolt"
            disabled={swapDisabled}
            aria-label={`${messages.actions.use}: ${reading.name}`}
            onClick={() => actions.swapTo(reading)}
          >
            {messages.actions.use}
          </Button>
        )}
        {needsLogin && (
          <Button
            size="sm"
            variant={ButtonVariant.Primary}
            icon="refresh"
            disabled={loginDisabled}
            aria-label={`${messages.actions.signInAgain}: ${reading.name}`}
            onClick={() => actions.signInAgain(reading)}
          >
            {messages.actions.signInAgain}
          </Button>
        )}
        {!needsLogin && <PriorityButton reading={reading} />}
        <Button
          size="sm"
          variant={ButtonVariant.Ghost}
          icon="settings"
          disabled={actions.busy}
          aria-label={`${messages.actions.manage}: ${reading.name}`}
          onClick={() => actions.manage(reading)}
        >
          {messages.actions.manage}
        </Button>
      </div>
      {!needsLogin && <PriorityButtonHint reading={reading} />}
    </>
  );
}

export function Toolbar() {
  const actions = useAccountActions();
  const disabled =
    actions.busy || !actions.supports({ kind: "add", id: "x", label: "x", class: "work", replace: false });
  return (
    <Button icon="plus" disabled={disabled} onClick={actions.openAdd}>
      {actions.messages.actions.add}
    </Button>
  );
}
