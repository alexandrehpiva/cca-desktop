import { useCallback, useEffect, useRef, useState } from "react";
import type { PriorityStatus } from "../../contracts/priority";
import { isRecentEnd, SECOND_MS, secondsUntil } from "./model";
import type { PriorityDeps } from "./platform";
import type { EndedPriority } from "./state";

/** A prioridade muda pouco: a leitura é barata e a contagem é local, então 30 s bastam. */
export const PRIORITY_POLL_MS = 30_000;
/** A chave do ajuste (a troca automática) é relida de tempos em tempos, não a cada leitura. */
const AUTO_SWAP_EVERY = 4;
const DISMISSED_KEY = "cca.priority.dismissedEnd";

function dismissedMark(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

function rememberDismissed(mark: string): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, mark);
  } catch {
    // Sem armazenamento a pessoa vê o aviso de novo na próxima abertura; nada mais quebra.
  }
}

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

export interface PriorityReading {
  readonly status: PriorityStatus | null;
  readonly autoSwapOn: boolean | null;
  readonly wakeResumes: boolean | null;
  readonly secondsLeft: number;
  readonly now: number;
  readonly ended: EndedPriority | null;
  reload(): void;
  dismissEnded(): void;
}

/**
 * Lê a prioridade do cca (e se a troca automática está ligada) e conta o tempo no relógio local. Sem `deps` ou com
 * `enabled` falso não lê nada. O relógio de 1 s só roda enquanto há prioridade, e conta a partir de `until`.
 */
export function usePriority(deps: PriorityDeps | undefined, enabled: boolean): PriorityReading {
  const [status, setStatus] = useState<PriorityStatus | null>(null);
  const [autoSwapOn, setAutoSwapOn] = useState<boolean | null>(null);
  const [wakeResumes, setWakeResumes] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<string | null>(dismissedMark);
  const sequence = useRef(0);
  const applied = useRef(0);
  const rounds = useRef(0);
  const reloadRef = useRef<() => void>(() => undefined);

  const active = enabled && deps !== undefined;
  const pollMs = deps?.pollMs ?? PRIORITY_POLL_MS;

  useEffect(() => {
    if (!active || deps === undefined) {
      setStatus(null);
      return;
    }
    let alive = true;
    const read = (force: boolean) => {
      if (!force && !isVisible()) return;
      sequence.current += 1;
      const mine = sequence.current;
      void deps.port.readStatus().then((result) => {
        // Uma leitura mais velha nunca cobre uma mais nova (por exemplo, uma que chegou depois de encerrar).
        if (!alive || !result.ok || mine < applied.current) return;
        applied.current = mine;
        setStatus(result.value);
      });
      if (force || rounds.current % AUTO_SWAP_EVERY === 0) {
        void deps.readSettings().then((result) => {
          if (!alive || !result.ok) return;
          setAutoSwapOn(result.value.autoSwap);
          setWakeResumes(result.value.wakeResumes);
        });
      }
      rounds.current += 1;
    };
    reloadRef.current = () => read(true);
    read(true);
    const timer = setInterval(() => read(false), pollMs);
    return () => {
      alive = false;
      clearInterval(timer);
      reloadRef.current = () => undefined;
    };
  }, [active, deps, pollMs]);

  const run = status?.priority ?? null;
  useEffect(() => {
    if (run === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), SECOND_MS);
    return () => clearInterval(timer);
  }, [run]);

  const secondsLeft = run === null ? 0 : secondsUntil(run.until, now);
  const until = run?.until ?? null;
  // O prazo chegou no relógio local: relê uma vez para a tela largar a prioridade que o cca já encerrou.
  useEffect(() => {
    if (until !== null && secondsLeft === 0) reloadRef.current();
  }, [until, secondsLeft]);

  const reload = useCallback(() => reloadRef.current(), []);

  const last = status?.lastEnd ?? null;
  const mark = last === null ? null : `${last.accountId}@${last.at}`;
  const ended: EndedPriority | null =
    last !== null && status?.active === false && mark !== dismissed && isRecentEnd(last.at, Date.now())
      ? { accountId: last.accountId, at: last.at, reason: last.reason }
      : null;

  const dismissEnded = useCallback(() => {
    if (mark === null) return;
    rememberDismissed(mark);
    setDismissed(mark);
  }, [mark]);

  return { status, autoSwapOn, wakeResumes, secondsLeft, now, ended, reload, dismissEnded };
}
