import { useState } from "react";
import type { ScheduleTarget } from "../../contracts/ccaSettings";
import { CcaErrorCode } from "../../contracts/errors";
import type { SettingsPort } from "../../platform/settings";
import { Button, ButtonVariant, Dialog } from "../../ui";
import { fill } from "../status/format";
import { errorText, type HealthMessages } from "./messages";

export type ScheduleOutcome =
  | { readonly kind: "done"; readonly target: ScheduleTarget; readonly install: boolean }
  | { readonly kind: "unsupported"; readonly target: ScheduleTarget }
  | { readonly kind: "failed"; readonly target: ScheduleTarget; readonly reason: string };

/**
 * Liga ou remove um serviço em segundo plano. Muda algo no computador, então pede a confirmação da pessoa
 * antes (esta janela é só do app; a confirmação do modo do cca é para trocar de conta sozinho).
 */
export function ScheduleButton({
  target,
  install,
  label,
  variant = ButtonVariant.Secondary,
  port,
  messages,
  onFinished,
}: {
  readonly target: ScheduleTarget;
  readonly install: boolean;
  readonly label: string;
  readonly variant?: ButtonVariant;
  readonly port: Pick<SettingsPort, "changeSchedule">;
  readonly messages: HealthMessages;
  readonly onFinished: (outcome: ScheduleOutcome) => void;
}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const name = messages.names[target];

  async function run() {
    setWorking(true);
    const result = await port.changeSchedule(target, install);
    setWorking(false);
    setOpen(false);
    if (result.ok) return onFinished({ kind: "done", target, install });
    if (result.error.code === CcaErrorCode.Unsupported) return onFinished({ kind: "unsupported", target });
    onFinished({ kind: "failed", target, reason: result.error.ccaCode ?? result.error.code });
  }

  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        title={messages.reactivate.dialogTitle}
        closeLabel={messages.reactivate.close}
        onClose={() => !working && setOpen(false)}
        footer={
          <>
            <Button variant={ButtonVariant.Ghost} autoFocus disabled={working} onClick={() => setOpen(false)}>
              {messages.reactivate.cancel}
            </Button>
            <Button variant={ButtonVariant.Primary} loading={working} onClick={() => void run()}>
              {working ? messages.reactivate.working : messages.reactivate.confirm}
            </Button>
          </>
        }
      >
        {fill(install ? messages.reactivate.dialogOn : messages.reactivate.dialogOff, { name })}
      </Dialog>
    </>
  );
}

/** Texto do aviso depois da ação. */
export function outcomeNotice(
  outcome: ScheduleOutcome,
  messages: HealthMessages,
): { readonly tone: "success" | "warning" | "danger"; readonly title?: string; readonly text: string } {
  const name = messages.names[outcome.target];
  if (outcome.kind === "done") {
    const text = outcome.install ? messages.reactivate.doneOn : messages.reactivate.doneOff;
    return { tone: "success", text: fill(text, { name }) };
  }
  if (outcome.kind === "unsupported") {
    return {
      tone: "warning",
      title: messages.reactivate.unsupportedTitle,
      text: messages.reactivate.unsupported,
    };
  }
  return {
    tone: "danger",
    title: fill(messages.reactivate.failedTitle, { name }),
    text: errorText(messages, outcome.reason),
  };
}
