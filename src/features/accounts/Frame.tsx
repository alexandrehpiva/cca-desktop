import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountOperation } from "../../contracts/accounts";
import { AccountClass } from "../../contracts/status";
import { CcaFeature, offers } from "../../platform/cca";
import { Banner, BannerTone, Button } from "../../ui";
import {
  ABSENT,
  PriorityContext,
  PriorityPopover,
  type PriorityState,
  priorityConfirmExtra,
  usePriority,
} from "../priority";
import type { AccountReading, AccountsFrameProps } from "../status";
import { fill } from "../status/format";
import { AddForm, AddProgressDialog, type Leftover } from "./AddDialogs";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  type AccountActions,
  ActionsContext,
  type CapabilityState,
  type FrameDeps,
  useAccountsDeps,
} from "./context";
import { ManageDialog, RemoveSureDialog } from "./ManageDialogs";
import { accountsMessagesFor, refusalText } from "./messages";
import { accountIdFor, type Outcome, requiredFeatures, summarizeSwap } from "./model";
import { useAccountSession } from "./useAccountSession";

type DialogState =
  | { readonly kind: "none" }
  | { readonly kind: "add-form" }
  | {
      readonly kind: "progress";
      readonly operation: Extract<AccountOperation, { kind: "add" }>;
      readonly name: string;
    }
  | { readonly kind: "manage"; readonly id: string }
  | { readonly kind: "remove-sure"; readonly id: string };

interface Notice {
  readonly tone: BannerTone;
  readonly text: string;
  readonly undo: boolean;
  readonly retry: AccountOperation | null;
}

/** As operações que o app pode pedir; o aviso de "atualize o cca" aparece se alguma faltar. */
const EVERY_OPERATION: readonly AccountOperation[] = [
  { kind: "swap", id: "x" },
  { kind: "undo" },
  { kind: "add", id: "x", label: "x", class: AccountClass.Work, replace: false },
  { kind: "add", id: "x", label: null, class: null, replace: true },
  { kind: "rename", id: "x", label: "x" },
  { kind: "remove", id: "x" },
];

function useCapability(cca: FrameDeps["cca"]): { capability: CapabilityState; recheck: () => void } {
  const [capability, setCapability] = useState<CapabilityState>({ state: "checking" });
  const alive = useRef(true);
  const recheck = useCallback(() => {
    setCapability({ state: "checking" });
    void cca.probeCompatibility().then((result) => {
      if (!alive.current) return;
      setCapability(
        result.ok
          ? { state: "ready", compatibility: result.value }
          : { state: "failed", error: result.error },
      );
    });
  }, [cca]);
  useEffect(() => {
    alive.current = true;
    recheck();
    return () => {
      alive.current = false;
    };
  }, [recheck]);
  return { capability, recheck };
}

function supportsOperation(capability: CapabilityState, operation: AccountOperation): boolean {
  if (capability.state !== "ready") return false;
  return requiredFeatures(operation).every((feature) =>
    offers(capability.compatibility, feature as Parameters<typeof offers>[1]),
  );
}

function noticeFor(
  messages: ReturnType<typeof accountsMessagesFor>,
  outcome: Exclude<Outcome, { kind: "done" }>,
  operation: AccountOperation,
): Notice | null {
  const retry = operation;
  const base = { undo: false, retry } as const;
  switch (outcome.kind) {
    case "cancelled":
    case "declined":
      return {
        ...base,
        tone: BannerTone.Info,
        text: outcome.kind === "declined" ? messages.outcome.declined : messages.swap.cancelled,
      };
    case "expired":
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.expired };
    case "outdated":
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.outdated, retry: null };
    case "missing":
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.missing, retry: null };
    case "unavailable":
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.unavailable };
    case "busy":
      return { ...base, tone: BannerTone.Info, text: messages.outcome.busy };
    case "timed-out":
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.timedOut };
    case "refused":
      // O texto do próprio cca nunca aparece: é técnico e em inglês. Um código sem frase própria cai na genérica.
      return { ...base, tone: BannerTone.Warning, text: refusalText(messages, outcome.code) };
    default:
      return { ...base, tone: BannerTone.Warning, text: messages.outcome.error };
  }
}

function NoticeView({
  notice,
  messages,
  busy,
  onUndo,
  onRetry,
  onDismiss,
}: {
  readonly notice: Notice;
  readonly messages: ReturnType<typeof accountsMessagesFor>;
  readonly busy: boolean;
  readonly onUndo: () => void;
  readonly onRetry: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <div className="accounts-notice">
      <Banner tone={notice.tone} onDismiss={onDismiss} dismissLabel={messages.actions.dismiss}>
        {notice.text}
      </Banner>
      {(notice.undo || notice.retry !== null) && (
        <div className="accounts-notice__row">
          {notice.undo && (
            <Button size="sm" disabled={busy} onClick={onUndo}>
              {messages.actions.undo}
            </Button>
          )}
          {notice.retry !== null && (
            <Button size="sm" disabled={busy} onClick={onRetry}>
              {messages.actions.tryAgain}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** A peça que envolve a tela Contas: guarda a operação em andamento, as janelas e os avisos. */
export function AccountsFrame({ status, readings, children }: AccountsFrameProps) {
  const deps = useAccountsDeps();
  const messages = accountsMessagesFor(deps.locale);
  const session = useAccountSession(deps.accounts);
  const { capability, recheck } = useCapability(deps.cca);
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [leftover, setLeftover] = useState<Leftover>(null);
  const known = useRef<readonly AccountReading[]>(readings);
  known.current = readings.length > 0 ? readings : known.current;

  const nameOf = useCallback(
    (id: string | null): string =>
      id === null ? "" : (known.current.find((reading) => reading.id === id)?.name ?? id),
    [],
  );
  const supports = (operation: AccountOperation) => supportsOperation(capability, operation);
  const priorityOffered = deps.priority !== undefined && supports({ kind: "priority-stop" });
  const priorityOutdated =
    deps.priority !== undefined &&
    capability.state === "ready" &&
    !offers(capability.compatibility, CcaFeature.Priority);
  const priority = usePriority(deps.priority, priorityOffered);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const priorityRunning = priority.status?.active === true;
  // Os detalhes só existem enquanto há prioridade: uma nova não abre sozinha por causa de uma antiga.
  useEffect(() => {
    if (!priorityRunning) setDetailsOpen(false);
  }, [priorityRunning]);

  /** Depois de um cadastro que não terminou: a conta chegou a ser guardada? A lista do cca responde. */
  const checkLeftover = async (id: string) => {
    const result = await deps.status.readStatus({ live: false });
    const found =
      result.ok &&
      result.value.accounts.some((account) => account.id === id || account.id === `${id}-measure`);
    setLeftover(found ? "stored" : "nothing");
  };

  const run = async (operation: AccountOperation): Promise<Outcome> => {
    {
      setNotice(null);
      setLeftover(null);
      const outcome = await session.start(operation);
      if (changesPriority(operation)) priority.reload();
      if (outcome.kind === "done") {
        handleDone(operation, outcome.result);
      } else {
        if (outcome.kind === "refused" && outcome.code === "unknown-account") status.reload();
        if (operation.kind === "add") {
          if (!operation.replace) void checkLeftover(operation.id);
          status.reload();
        } else {
          const next = noticeFor(messages, outcome, operation);
          if (next !== null) setNotice(next);
        }
      }
      return outcome;

      function handleDone(done: AccountOperation, result: Readonly<Record<string, unknown>>) {
        status.reload();
        switch (done.kind) {
          case "swap": {
            const summary = summarizeSwap(result);
            const name = nameOf(summary.kind === "unknown" ? done.id : (summary.to ?? done.id));
            setNotice({
              tone: summary.kind === "noop" ? BannerTone.Info : BannerTone.Success,
              text: fill(summary.kind === "noop" ? messages.swap.noop : messages.swap.done, { name }),
              undo: summary.kind === "switched",
              retry: null,
            });
            break;
          }
          case "undo": {
            const summary = summarizeSwap(result);
            setNotice({
              tone: BannerTone.Success,
              text: fill(messages.swap.undone, {
                name: nameOf(summary.kind === "unknown" ? null : summary.to),
              }),
              undo: false,
              retry: null,
            });
            break;
          }
          case "add":
            status.measureNow();
            break;
          case "rename":
            setNotice(success(fill(messages.manage.renamed, { name: done.label })));
            break;
          case "set-class":
            setNotice(
              success(
                fill(messages.manage.classChanged, {
                  name: nameOf(done.id),
                  class: done.class === AccountClass.Work ? messages.add.work : messages.add.personal,
                }),
              ),
            );
            break;
          case "set-auto-swap":
            setNotice(
              success(
                fill(done.enabled ? messages.manage.autoSwapOnDone : messages.manage.autoSwapOffDone, {
                  name: nameOf(done.id),
                }),
              ),
            );
            break;
          case "remove":
            setNotice(success(fill(messages.manage.removed, { name: nameOf(done.id) })));
            break;
        }
      }
    }
  };

  const startAdd = (operation: Extract<AccountOperation, { kind: "add" }>, name: string) => {
    setDialog({ kind: "progress", operation, name });
    void run(operation);
  };

  const actions: AccountActions = {
    messages,
    capability,
    supports,
    busy: session.running,
    readings,
    swapTo: (reading) => void run({ kind: "swap", id: reading.id }),
    manage: (reading) => setDialog({ kind: "manage", id: reading.id }),
    signInAgain: (reading) =>
      startAdd({ kind: "add", id: reading.id, label: null, class: null, replace: true }, reading.name),
    openAdd: () => setDialog({ kind: "add-form" }),
    recheck,
    probeClaude: () => deps.accounts.probeClaude(),
  };

  const priorityState: PriorityState =
    deps.priority === undefined
      ? ABSENT
      : {
          supported: priorityOffered,
          outdated: priorityOutdated,
          status: priority.status,
          run: priority.status?.active === true ? priority.status.priority : null,
          secondsLeft: priority.secondsLeft,
          autoSwapOn: priority.autoSwapOn,
          wakeResumes: priority.wakeResumes,
          busy: session.running,
          locale: deps.locale,
          timeZone: deps.priority.timeZone,
          now: priority.now,
          ended: priority.ended,
          detailsOpen,
          start: (id, minutes, stopAtPercent) =>
            void run({ kind: "priority-start", id, minutes, stopAtPercent }),
          extend: (minutes) => void run({ kind: "priority-extend", minutes }),
          stop: () => void run({ kind: "priority-stop" }),
          dismissEnded: priority.dismissEnded,
          openDetails: () => setDetailsOpen(true),
          closeDetails: () => setDetailsOpen(false),
        };

  const managed =
    dialog.kind === "manage" ? (readings.find((reading) => reading.id === dialog.id) ?? null) : null;
  const removing =
    dialog.kind === "remove-sure" ? (readings.find((reading) => reading.id === dialog.id) ?? null) : null;
  const missingFeature =
    capability.state === "ready" &&
    EVERY_OPERATION.some((operation) => !supportsOperation(capability, operation));
  const progress = dialog.kind === "progress" ? dialog : null;

  return (
    <ActionsContext.Provider value={actions}>
      <PriorityContext.Provider value={priorityState}>
        <div className="accounts-frame">
          {missingFeature && (
            <div className="accounts-notice">
              <Banner tone={BannerTone.Warning} title={messages.capability.outdatedTitle}>
                {messages.capability.outdatedBody}
              </Banner>
              <div className="accounts-notice__row">
                <span className="accounts-muted">{messages.capability.outdatedHow}</span>
                <code className="accounts-code-line">{messages.capability.outdatedCommand}</code>
                <Button size="sm" onClick={recheck}>
                  {messages.actions.checkAgain}
                </Button>
              </div>
            </div>
          )}
          {session.running &&
            session.operation?.kind !== "add" &&
            !isPriorityOperation(session.operation) && (
              <Banner tone={BannerTone.Info}>{messages.swap.running}</Banner>
            )}
          {notice !== null && !session.running && (
            <NoticeView
              notice={notice}
              messages={messages}
              busy={session.running}
              onUndo={() => void run({ kind: "undo" })}
              onRetry={() => notice.retry !== null && void run(notice.retry)}
              onDismiss={() => setNotice(null)}
            />
          )}
          {children}
        </div>

        <ConfirmDialog
          request={session.confirm}
          messages={messages}
          onDecide={session.decide}
          extra={
            session.confirm === null
              ? undefined
              : priorityConfirmExtra(session.operation, priorityState, known.current)
          }
        />
        <PriorityPopover readings={readings} />

        <AddForm
          open={dialog.kind === "add-form"}
          messages={messages}
          onClose={() => setDialog({ kind: "none" })}
          onSubmit={({ label, class: accountClass }) => {
            const id = accountIdFor(
              label,
              readings.map((reading) => reading.id),
            );
            startAdd({ kind: "add", id, label, class: accountClass, replace: false }, label);
          }}
        />

        <AddProgressDialog
          open={progress !== null}
          messages={messages}
          name={progress?.name ?? ""}
          replace={progress?.operation.replace ?? false}
          progress={session.progress}
          running={session.running}
          cancelling={session.cancelling}
          outcome={session.outcome}
          leftover={leftover}
          onSubmitCode={session.submitCode}
          onOpenBrowser={(url) => void deps.accounts.openBrowser(url)}
          onCancel={session.cancel}
          onClose={() => {
            setDialog({ kind: "none" });
            session.reset();
          }}
          onRetry={() => progress !== null && startAdd(progress.operation, progress.name)}
        />

        <ManageDialog
          reading={managed}
          messages={messages}
          busy={session.running}
          canManage={supports({ kind: "rename", id: "x", label: "x" })}
          canSignInAgain={supports({ kind: "add", id: "x", label: null, class: null, replace: true })}
          canRemove={supports({ kind: "remove", id: "x" })}
          canSetAutoSwap={supports({ kind: "set-auto-swap", id: "x", enabled: true })}
          onSetAutoSwap={(enabled) => {
            if (managed !== null) void run({ kind: "set-auto-swap", id: managed.id, enabled });
          }}
          onRename={(label) => {
            if (managed === null) return;
            setDialog({ kind: "none" });
            void run({ kind: "rename", id: managed.id, label });
          }}
          onSetClass={(accountClass) => {
            if (managed === null) return;
            setDialog({ kind: "none" });
            void run({ kind: "set-class", id: managed.id, class: accountClass });
          }}
          onSignInAgain={() => {
            if (managed !== null) actions.signInAgain(managed);
          }}
          onRemove={() => managed !== null && setDialog({ kind: "remove-sure", id: managed.id })}
          onClose={() => setDialog({ kind: "none" })}
        />

        <RemoveSureDialog
          reading={removing}
          messages={messages}
          onClose={() =>
            setDialog(removing === null ? { kind: "none" } : { kind: "manage", id: removing.id })
          }
          onConfirm={() => {
            if (removing === null) return;
            setDialog({ kind: "none" });
            void run({ kind: "remove", id: removing.id });
          }}
        />
      </PriorityContext.Provider>
    </ActionsContext.Provider>
  );
}

function isPriorityOperation(operation: AccountOperation | null): boolean {
  return operation?.kind.startsWith("priority-") === true;
}

/** Estas operações mudam a prioridade (ou a encerram, como a troca manual): a leitura é refeita ao terminar. */
function changesPriority(operation: AccountOperation): boolean {
  return operation.kind === "swap" || operation.kind === "undo" || isPriorityOperation(operation);
}

function success(text: string): Notice {
  return { tone: BannerTone.Success, text, undo: false, retry: null };
}
