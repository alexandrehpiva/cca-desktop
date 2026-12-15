import { useCallback, useEffect, useRef, useState } from "react";
import type { CcaError } from "../../contracts/errors";
import type { StatusGateway } from "../../contracts/gateway";
import type { StatusReport } from "../../contracts/status";

/** Leitura do cache do cca, que é barata (cerca de 0,2 s); a medição ao vivo só acontece quando a pessoa pede. */
export const POLL_INTERVAL_MS = 60_000;
export const POLL_MAX_BACKOFF_MS = 5 * 60_000;

export interface StatusState {
  /** Último relatório lido; continua na tela enquanto uma nova leitura roda ou falha. */
  readonly report: StatusReport | null;
  /** Primeira leitura em andamento (ainda não há o que mostrar). */
  readonly loading: boolean;
  /** Falha da leitura periódica ou inicial; só vira tela de erro quando não há relatório. */
  readonly error: CcaError | null;
  /** "Medir agora" em andamento. */
  readonly measuring: boolean;
  /** "Medir agora" falhou; o relatório anterior segue válido. */
  readonly measureError: CcaError | null;
  /** Instante (ms) da última leitura aplicada. */
  readonly readAt: number | null;
}

export interface StatusControls extends StatusState {
  measureNow(): void;
  reload(): void;
  dismissMeasureError(): void;
}

const INITIAL: StatusState = {
  report: null,
  loading: true,
  error: null,
  measuring: false,
  measureError: null,
  readAt: null,
};

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

/**
 * Mantém o relatório do status. A cada minuto relê o cache, só enquanto a janela está visível, sem
 * sobrepor leituras e com espera maior depois de falhas. "Medir agora" é a única leitura ao vivo.
 */
export function useStatusReport(
  gateway: StatusGateway,
  options: { readonly pollMs?: number } = {},
): StatusControls {
  const pollMs = options.pollMs ?? POLL_INTERVAL_MS;
  const [state, setState] = useState<StatusState>(INITIAL);
  const sequence = useRef(0);
  const applied = useRef(0);
  const pollInFlight = useRef(false);
  const measureInFlight = useRef(false);
  const failures = useRef(0);
  const lastReadAt = useRef<number | null>(null);
  const alive = useRef(true);

  const readCache = useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    const mine = ++sequence.current;
    const result = await gateway.readStatus({ live: false });
    pollInFlight.current = false;
    // Uma leitura mais nova (por exemplo, a medição ao vivo) já foi aplicada: esta é velha.
    if (!alive.current || mine < applied.current) return;
    applied.current = mine;
    if (result.ok) {
      failures.current = 0;
      lastReadAt.current = Date.now();
      setState((previous) => ({
        ...previous,
        report: result.value,
        loading: false,
        error: null,
        readAt: Date.now(),
      }));
    } else {
      failures.current += 1;
      setState((previous) => ({ ...previous, loading: false, error: result.error }));
    }
  }, [gateway]);

  const measureNow = useCallback(() => {
    if (measureInFlight.current) return;
    measureInFlight.current = true;
    setState((previous) => ({ ...previous, measuring: true, measureError: null }));
    const mine = ++sequence.current;
    void gateway.readStatus({ live: true }).then((result) => {
      measureInFlight.current = false;
      if (!alive.current) return;
      if (result.ok) {
        applied.current = Math.max(applied.current, mine);
        failures.current = 0;
        lastReadAt.current = Date.now();
        setState((previous) => ({
          ...previous,
          report: result.value,
          loading: false,
          error: null,
          measuring: false,
          readAt: Date.now(),
        }));
      } else {
        setState((previous) => ({ ...previous, measuring: false, measureError: result.error }));
      }
    });
  }, [gateway]);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      const wait = Math.min(pollMs * 2 ** failures.current, Math.max(POLL_MAX_BACKOFF_MS, pollMs));
      timer = setTimeout(async () => {
        if (isVisible() && !measureInFlight.current) await readCache();
        if (alive.current) schedule();
      }, wait);
    };

    void readCache();
    schedule();

    const onVisible = () => {
      if (!isVisible()) return;
      const age = lastReadAt.current === null ? Number.POSITIVE_INFINITY : Date.now() - lastReadAt.current;
      if (age >= pollMs) void readCache();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      alive.current = false;
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [readCache, pollMs]);

  const reload = useCallback(() => {
    setState((previous) =>
      previous.report === null ? { ...previous, loading: true, error: null } : previous,
    );
    void readCache();
  }, [readCache]);

  const dismissMeasureError = useCallback(
    () => setState((previous) => ({ ...previous, measureError: null })),
    [],
  );

  return { ...state, measureNow, reload, dismissMeasureError };
}

/** Relógio da tela: renova a cada meio minuto para a idade da medida e os horários não ficarem parados. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
