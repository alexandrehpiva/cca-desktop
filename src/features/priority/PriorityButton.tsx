import { useState } from "react";
import { Badge, BadgeTone, Button, Icon } from "../../ui";
import type { AccountReading } from "../status";
import { fill } from "../status/format";
import { priorityMessagesFor } from "./messages";
import { PriorityDialog } from "./PriorityDialog";
import { usePriorityState } from "./state";

/** "Prioridade" no cartão da conta que está sendo priorizada. */
export function PriorityMark({ reading }: { readonly reading: AccountReading }) {
  const state = usePriorityState();
  if (!state.supported || state.run?.accountId !== reading.id) return null;
  const messages = priorityMessagesFor(state.locale);
  return (
    <Badge tone={BadgeTone.Accent}>
      <Icon name="bolt" />
      {messages.button.mark}
    </Badge>
  );
}

const hintId = (accountId: string) => `priority-hint-${accountId}`;

/** Embaixo da linha de botões do cartão: por que "Priorizar..." está desativado. */
export function PriorityButtonHint({ reading }: { readonly reading: AccountReading }) {
  const state = usePriorityState();
  if (!state.supported || state.autoSwapOn !== false) return null;
  return (
    <p className="priority-hint" id={hintId(reading.id)}>
      {priorityMessagesFor(state.locale).button.needAutoSwap}
    </p>
  );
}

/**
 * "Priorizar..." no pé do cartão (AC-47). Não existe com um cca sem a função (AC-53); com a troca automática
 * desligada fica desativado e diz o que fazer.
 */
export function PriorityButton({ reading }: { readonly reading: AccountReading }) {
  const state = usePriorityState();
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  if (!state.supported) return null;
  const messages = priorityMessagesFor(state.locale);
  const needsAutoSwap = state.autoSwapOn === false;

  return (
    <>
      <Button
        size="sm"
        disabled={state.busy || needsAutoSwap}
        aria-label={fill(messages.button.aria, { name: reading.name })}
        aria-describedby={needsAutoSwap ? hintId(reading.id) : undefined}
        onClick={() => {
          setOpened(opened + 1);
          setOpen(true);
        }}
      >
        {messages.button.label}
      </Button>
      <PriorityDialog
        key={opened}
        open={open}
        accountName={reading.name}
        onClose={() => setOpen(false)}
        onActivate={(minutes, stopAtPercent) => {
          setOpen(false);
          state.start(reading.id, minutes, stopAtPercent);
        }}
      />
    </>
  );
}
