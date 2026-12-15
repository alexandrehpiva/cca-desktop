import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountOperation, ConfirmRequired, SessionEvent } from "../../contracts/accounts";
import type { AccountGateway } from "../../contracts/gateway";
import { type AddProgress, INITIAL_PROGRESS, type Outcome, outcomeOf, reduceProgress } from "./model";

export interface SessionState {
  /** A operação em andamento ou a última que terminou. */
  readonly operation: AccountOperation | null;
  readonly running: boolean;
  /** O pedido de confirmação que está na tela. */
  readonly confirm: ConfirmRequired | null;
  readonly progress: AddProgress;
  /** Como terminou; `null` enquanto roda. */
  readonly outcome: Outcome | null;
  readonly cancelling: boolean;
}

const IDLE: SessionState = {
  operation: null,
  running: false,
  confirm: null,
  progress: INITIAL_PROGRESS,
  outcome: null,
  cancelling: false,
};

export interface SessionControls extends SessionState {
  /** Roda a operação e devolve como terminou. Uma só por vez: com outra em andamento, devolve `busy`. */
  start(operation: AccountOperation): Promise<Outcome>;
  /** Responde ao pedido de confirmação da tela. Nunca é chamada sem um clique da pessoa. */
  decide(approve: boolean): void;
  submitCode(code: string): void;
  cancel(): void;
  reset(): void;
}

/** Uma conversa com o cca: a operação, a confirmação pendente, o andamento do cadastro e o desfecho. */
export function useAccountSession(gateway: AccountGateway): SessionControls {
  const [state, setState] = useState<SessionState>(IDLE);
  const running = useRef(false);
  const alive = useRef(true);
  const pending = useRef<ConfirmRequired | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = useCallback(
    async (operation: AccountOperation): Promise<Outcome> => {
      if (running.current) return { kind: "busy" };
      running.current = true;
      pending.current = null;
      setState({ ...IDLE, operation, running: true });
      const onEvent = (event: SessionEvent) => {
        if (!alive.current) return;
        if (event.kind === "confirm-required") {
          pending.current = event;
          setState((previous) => ({ ...previous, confirm: event }));
        } else if (event.kind === "confirmed") {
          pending.current = null;
          setState((previous) => ({
            ...previous,
            confirm: null,
            progress: reduceProgress(previous.progress, event),
          }));
        } else {
          setState((previous) => ({ ...previous, progress: reduceProgress(previous.progress, event) }));
        }
      };
      const outcome = outcomeOf(await gateway.run(operation, onEvent));
      running.current = false;
      pending.current = null;
      if (alive.current) {
        setState((previous) => ({ ...previous, running: false, confirm: null, cancelling: false, outcome }));
      }
      return outcome;
    },
    [gateway],
  );

  const decide = useCallback(
    (approve: boolean) => {
      const request = pending.current;
      if (request === null) return;
      // O pedido sai da tela na hora: uma resposta vale uma vez, só para este pedido.
      pending.current = null;
      setState((previous) => ({ ...previous, confirm: null }));
      void gateway.decide(request.requestId, approve, request.method);
    },
    [gateway],
  );

  const submitCode = useCallback(
    (code: string) => {
      void gateway.submitCode(code);
    },
    [gateway],
  );

  const cancel = useCallback(() => {
    setState((previous) => (previous.running ? { ...previous, cancelling: true } : previous));
    void gateway.cancel();
  }, [gateway]);

  const reset = useCallback(() => {
    if (!running.current) setState(IDLE);
  }, []);

  return { ...state, start, decide, submitCode, cancel, reset };
}
