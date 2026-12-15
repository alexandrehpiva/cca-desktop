import { useState } from "react";
import { Button, ButtonVariant, Dialog, Switch, TextField } from "../../ui";
import { fill } from "../status/format";
import { endsText } from "./endText";
import { priorityMessagesFor } from "./messages";
import { DEFAULT_MINUTES, fieldsOf, readFields, SHORTCUT_HOURS, stopAtFor } from "./model";
import { usePriorityState } from "./state";
import { useClock } from "./useClock";

const CLOCK_MS = 30_000;
const MINUTES_PER_HOUR = 60;

/** A caixa de prazo (Figura 4): horas e minutos, atalhos, o horário em que termina e a opção de parar aos 99%. */
export function PriorityDialog({
  open,
  accountName,
  onClose,
  onActivate,
}: {
  readonly open: boolean;
  readonly accountName: string;
  readonly onClose: () => void;
  readonly onActivate: (minutes: number, stopAtPercent: number | null) => void;
}) {
  const state = usePriorityState();
  const messages = priorityMessagesFor(state.locale);
  const [fields, setFields] = useState(() => fieldsOf(DEFAULT_MINUTES));
  const [stopEarly, setStopEarly] = useState(false);
  const now = useClock(CLOCK_MS);
  const parsed = readFields(fields);
  const problem = parsed.ok ? undefined : messages.dialog.problem[parsed.problem];

  return (
    <Dialog
      open={open}
      title={`${messages.dialog.title} ${accountName}`}
      onClose={onClose}
      closeLabel={messages.dialog.close}
      footer={
        <>
          <Button onClick={onClose}>{messages.dialog.cancel}</Button>
          <Button
            variant={ButtonVariant.Primary}
            disabled={!parsed.ok}
            onClick={() => parsed.ok && onActivate(parsed.minutes, stopAtFor(stopEarly))}
          >
            {messages.dialog.activate}
          </Button>
        </>
      }
    >
      <div className="priority-dialog">
        <fieldset className="priority-dialog__fields">
          <legend className="sr-only">{messages.dialog.hoursMinutes}</legend>
          <TextField
            label={messages.dialog.hours}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={fields.hours}
            error={problem}
            onChange={(event) => setFields({ ...fields, hours: event.target.value })}
          />
          <span className="priority-dialog__colon" aria-hidden="true">
            :
          </span>
          <TextField
            label={messages.dialog.minutes}
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            value={fields.minutes}
            onChange={(event) => setFields({ ...fields, minutes: event.target.value })}
          />
        </fieldset>
        <fieldset className="priority-dialog__shortcuts">
          <legend className="sr-only">{messages.dialog.shortcuts}</legend>
          {SHORTCUT_HOURS.map((hours) => (
            <Button key={hours} size="sm" onClick={() => setFields(fieldsOf(hours * MINUTES_PER_HOUR))}>
              {fill(messages.dialog.shortcut, { hours: String(hours) })}
            </Button>
          ))}
        </fieldset>
        {parsed.ok && (
          <p className="priority-dialog__ends" aria-live="polite">
            {endsText(messages, parsed.minutes, now, state.locale, state.timeZone)}
          </p>
        )}
        <p className="priority-dialog__explain">{fill(messages.dialog.explain, { name: accountName })}</p>
        <Switch
          label={messages.dialog.stopEarly}
          hint={
            state.wakeResumes === true
              ? `${messages.dialog.stopEarlyHint} ${messages.dialog.stopEarlyResume}`
              : messages.dialog.stopEarlyHint
          }
          checked={stopEarly}
          onChange={setStopEarly}
        />
      </div>
    </Dialog>
  );
}
