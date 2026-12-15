import { type FormEvent, useEffect, useState } from "react";
import { AccountClass } from "../../contracts/status";
import { Banner, BannerTone, Button, ButtonVariant, Dialog, Segmented, Switch, TextField } from "../../ui";
import type { AccountReading } from "../status";
import { fill } from "../status/format";
import { type AccountsMessages, labelProblemText } from "./messages";
import { labelProblem } from "./model";

/** Gerência de uma conta: renomear, mudar a classe, entrar de novo e remover. */
export function ManageDialog({
  reading,
  messages,
  busy,
  canManage,
  canSignInAgain,
  canRemove,
  canSetAutoSwap,
  onRename,
  onSetClass,
  onSetAutoSwap,
  onSignInAgain,
  onRemove,
  onClose,
}: {
  readonly reading: AccountReading | null;
  readonly messages: AccountsMessages;
  readonly busy: boolean;
  readonly canManage: boolean;
  readonly canSignInAgain: boolean;
  readonly canRemove: boolean;
  /** O cca instalado tem os modos automáticos; sem eles o interruptor não aparece. */
  readonly canSetAutoSwap: boolean;
  readonly onRename: (label: string) => void;
  readonly onSetClass: (accountClass: AccountClass) => void;
  readonly onSetAutoSwap: (enabled: boolean) => void;
  readonly onSignInAgain: () => void;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}) {
  const [label, setLabel] = useState("");
  const [accountClass, setAccountClass] = useState<AccountClass>(AccountClass.Work);
  const id = reading?.id ?? null;

  useEffect(() => {
    if (reading !== null) {
      setLabel(reading.name);
      setAccountClass(reading.accountClass);
    }
  }, [reading]);

  const labelError = labelProblem(label);
  const renameChanged = reading !== null && label.trim() !== reading.name;
  const submitRename = (event: FormEvent) => {
    event.preventDefault();
    if (renameChanged && labelError === null) onRename(label.trim());
  };

  return (
    <Dialog
      open={id !== null}
      title={reading === null ? "" : fill(messages.manage.title, { name: reading.name })}
      onClose={onClose}
      closeLabel={messages.manage.closeLabel}
      footer={<Button onClick={onClose}>{messages.actions.close}</Button>}
    >
      {reading !== null && (
        <div className="accounts-manage">
          <form className="accounts-manage__section" onSubmit={submitRename} noValidate>
            <TextField
              label={messages.manage.renameLabel}
              value={label}
              autoComplete="off"
              disabled={!canManage}
              error={renameChanged ? labelProblemText(messages, label) : undefined}
              onChange={(event) => setLabel(event.target.value)}
            />
            <Button type="submit" disabled={busy || !canManage || !renameChanged || labelError !== null}>
              {messages.manage.rename}
            </Button>
          </form>

          <div className="accounts-manage__section">
            <Segmented
              legend={messages.manage.classLabel}
              options={[
                { value: AccountClass.Work, label: messages.add.work },
                { value: AccountClass.Personal, label: messages.add.personal },
              ]}
              value={accountClass}
              onChange={setAccountClass}
            />
            <Button
              disabled={busy || !canManage || accountClass === reading.accountClass}
              onClick={() => onSetClass(accountClass)}
            >
              {messages.actions.save}
            </Button>
          </div>

          {canSetAutoSwap && (
            <div className="accounts-manage__section">
              <Switch
                label={messages.manage.autoSwapLabel}
                hint={messages.manage.autoSwapHelp}
                checked={!reading.excludedFromAuto}
                disabled={busy}
                onChange={onSetAutoSwap}
              />
            </div>
          )}

          <div className="accounts-manage__section">
            <p className="accounts-manage__hint">{messages.manage.signInAgainHint}</p>
            <Button icon="refresh" disabled={busy || !canSignInAgain} onClick={onSignInAgain}>
              {messages.manage.signInAgain}
            </Button>
          </div>

          <div className="accounts-manage__section accounts-manage__danger">
            <p className="accounts-manage__hint">
              {reading.active ? messages.manage.removeActive : messages.manage.removeHint}
            </p>
            <Button
              variant={ButtonVariant.Danger}
              disabled={busy || !canRemove || reading.active}
              onClick={onRemove}
            >
              {messages.manage.remove}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** A primeira das duas confirmações da remoção; a segunda é a do cca. O foco começa em quem desiste. */
export function RemoveSureDialog({
  reading,
  messages,
  onConfirm,
  onClose,
}: {
  readonly reading: AccountReading | null;
  readonly messages: AccountsMessages;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Dialog
      open={reading !== null}
      title={reading === null ? "" : fill(messages.manage.removeSure, { name: reading.name })}
      onClose={onClose}
      closeLabel={messages.actions.close}
      footer={
        <>
          <Button autoFocus onClick={onClose}>
            {messages.actions.cancel}
          </Button>
          <Button variant={ButtonVariant.Danger} onClick={onConfirm}>
            {messages.manage.removeAction}
          </Button>
        </>
      }
    >
      <Banner tone={BannerTone.Warning}>{messages.manage.removeSureBody}</Banner>
    </Dialog>
  );
}
