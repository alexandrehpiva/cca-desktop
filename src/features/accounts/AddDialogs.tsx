import { type FormEvent, useEffect, useId, useState } from "react";
import type { AccountClass } from "../../contracts/status";
import { AccountClass as Classes } from "../../contracts/status";
import { Banner, BannerTone, Button, ButtonVariant, Dialog, Icon, Segmented, TextField } from "../../ui";
import { fill } from "../status/format";
import { type AccountsMessages, labelProblemText, refusalText } from "./messages";
import {
  type AddProgress,
  labelProblem,
  type Outcome,
  type StepKey,
  type StepState,
  stepStates,
} from "./model";

/** Formulário da conta nova: só nome e classe. Entrar é no navegador, nunca aqui. */
export function AddForm({
  open,
  messages,
  onSubmit,
  onClose,
}: {
  readonly open: boolean;
  readonly messages: AccountsMessages;
  readonly onSubmit: (input: { label: string; class: AccountClass }) => void;
  readonly onClose: () => void;
}) {
  const formId = useId();
  const [label, setLabel] = useState("");
  const [accountClass, setAccountClass] = useState<AccountClass>(Classes.Work);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setLabel("");
      setAccountClass(Classes.Work);
      setTouched(false);
    }
  }, [open]);

  const error = touched ? labelProblemText(messages, label) : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (labelProblem(label) === null) onSubmit({ label: label.trim(), class: accountClass });
  };

  return (
    <Dialog
      open={open}
      title={messages.add.title}
      onClose={onClose}
      closeLabel={messages.actions.close}
      footer={
        <>
          <Button onClick={onClose}>{messages.actions.cancel}</Button>
          <Button type="submit" form={formId} variant={ButtonVariant.Primary}>
            {messages.add.start}
          </Button>
        </>
      }
    >
      <form id={formId} className="accounts-form" onSubmit={submit} noValidate>
        <p>{messages.add.intro}</p>
        <TextField
          label={messages.add.name}
          hint={messages.add.nameHint}
          error={error}
          value={label}
          autoFocus
          autoComplete="off"
          onChange={(event) => setLabel(event.target.value)}
          onBlur={() => setTouched(true)}
        />
        <Segmented
          legend={messages.add.classLegend}
          options={[
            { value: Classes.Work, label: messages.add.work },
            { value: Classes.Personal, label: messages.add.personal },
          ]}
          value={accountClass}
          onChange={setAccountClass}
        />
        <p className="accounts-form__hint">{messages.add.sameAccountHint}</p>
      </form>
    </Dialog>
  );
}

const STEP_ICON: Record<StepState, "check" | "alert" | "refresh" | "history"> = {
  done: "check",
  failed: "alert",
  active: "refresh",
  pending: "history",
};

function stepLabel(messages: AccountsMessages, key: StepKey): string {
  return messages.add.steps[key];
}

function CodeField({
  messages,
  onSubmit,
}: {
  readonly messages: AccountsMessages;
  readonly onSubmit: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (code.trim() === "") return;
    onSubmit(code);
    // O código vai embora na hora: não fica no estado nem na tela.
    setCode("");
  };
  return (
    <form className="accounts-code" onSubmit={send}>
      <TextField
        label={messages.add.codeLabel}
        hint={messages.add.codeHint}
        type="password"
        value={code}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => setCode(event.target.value)}
      />
      <Button type="submit" disabled={code.trim() === ""}>
        {messages.add.codeSend}
      </Button>
    </form>
  );
}

export type Leftover = "stored" | "nothing" | null;

/** O texto do desfecho de um cadastro que não terminou bem. */
function failureText(messages: AccountsMessages, outcome: Outcome, name: string, leftover: Leftover): string {
  if (leftover === "stored") {
    return fill(outcome.kind === "cancelled" ? messages.add.cancelledLeft : messages.add.failedLeft, {
      name,
    });
  }
  switch (outcome.kind) {
    case "cancelled":
    case "declined":
      return messages.add.cancelledNothing;
    case "expired":
      return `${messages.outcome.expired} ${messages.add.failedNothing}`;
    case "refused":
      return `${outcome.code === "same-real-account" ? messages.add.sameAccount : refusalText(messages, outcome.code)} ${
        outcome.code === "same-real-account" ? "" : messages.add.failedNothing
      }`.trim();
    case "outdated":
      return messages.outcome.outdated;
    case "missing":
      return messages.outcome.missing;
    case "unavailable":
      return messages.outcome.unavailable;
    case "busy":
      return messages.outcome.busy;
    case "timed-out":
      return `${messages.outcome.timedOut}`;
    default:
      return `${messages.outcome.error} ${messages.add.failedNothing}`;
  }
}

/** Andamento do cadastro: confirmação, os dois logins no navegador e a conta guardada. */
export function AddProgressDialog({
  open,
  messages,
  name,
  replace,
  progress,
  running,
  cancelling,
  outcome,
  leftover,
  onSubmitCode,
  onOpenBrowser,
  onCancel,
  onClose,
  onRetry,
}: {
  readonly open: boolean;
  readonly messages: AccountsMessages;
  readonly name: string;
  readonly replace: boolean;
  readonly progress: AddProgress;
  readonly running: boolean;
  readonly cancelling: boolean;
  readonly outcome: Outcome | null;
  readonly leftover: Leftover;
  readonly onSubmitCode: (code: string) => void;
  readonly onOpenBrowser: (url: string) => void;
  readonly onCancel: () => void;
  readonly onClose: () => void;
  readonly onRetry: () => void;
}) {
  const steps = stepStates(progress);
  const done = outcome?.kind === "done";
  const failed = outcome !== null && !done;
  const title = fill(replace ? messages.add.signInAgainTitle : messages.add.progressTitle, { name });
  const browser = progress.stage === "measurement" ? progress.browser.measurement : progress.browser.vault;
  const activeStep = steps.find((step) => step.state === "active")?.key;

  return (
    <Dialog
      open={open}
      title={title}
      onClose={running ? onCancel : onClose}
      closeLabel={messages.actions.close}
      footer={
        running ? (
          <Button disabled={cancelling} onClick={onCancel}>
            {cancelling ? messages.add.cancelling : messages.add.cancel}
          </Button>
        ) : (
          <>
            {failed && outcome.kind !== "cancelled" && outcome.kind !== "declined" && (
              <Button onClick={onRetry}>{messages.actions.tryAgain}</Button>
            )}
            <Button variant={ButtonVariant.Primary} onClick={onClose}>
              {done ? messages.actions.done : messages.actions.close}
            </Button>
          </>
        )
      }
    >
      <div className="accounts-progress">
        <ol className="accounts-steps" aria-label={messages.add.progressTitle.replace("{name}", name)}>
          {steps.map((step) => (
            <li key={step.key} className="accounts-step" data-state={step.state}>
              <Icon name={STEP_ICON[step.state]} />
              <span className="accounts-step__label">{stepLabel(messages, step.key)}</span>
              <span className="accounts-step__state">{messages.add.stepState[step.state]}</span>
            </li>
          ))}
        </ol>

        {running && progress.stage === "confirm" && (
          <p className="accounts-progress__note">{messages.add.waitingConfirm}</p>
        )}

        {running && activeStep !== undefined && activeStep !== "confirm" && activeStep !== "stored" && (
          <div className="accounts-progress__browser">
            {browser !== undefined && (
              <>
                <p>
                  {browser.opened
                    ? fill(messages.add.browserOpened, { host: browser.host })
                    : messages.add.browserNotOpened}
                </p>
                <Button size="sm" icon="refresh" onClick={() => onOpenBrowser(browser.url)}>
                  {messages.add.openAgain}
                </Button>
              </>
            )}
            {progress.unsafeAddress && (
              <Banner tone={BannerTone.Danger}>{messages.add.browserInvalid}</Banner>
            )}
            {progress.code?.state === "needed" && <CodeField messages={messages} onSubmit={onSubmitCode} />}
            {progress.code?.state === "received" && (
              <p className="accounts-progress__note" role="status">
                {messages.add.codeReceived}
              </p>
            )}
          </div>
        )}

        {outcome !== null && (
          <Banner tone={done ? BannerTone.Success : BannerTone.Warning}>
            {done
              ? fill(replace ? messages.add.storedAgain : messages.add.stored, { name })
              : failureText(messages, outcome, name, leftover)}
          </Banner>
        )}
      </div>
    </Dialog>
  );
}
