import { useCallback, useEffect, useRef, useState } from "react";
import type { AutoStatusExtended, DecisionEntry, SimulationReport } from "../../contracts/autoSwap";
import { type CcaError, CcaErrorCode } from "../../contracts/errors";
import type { AutoSwapPort, Result } from "../../contracts/gateway";
import type { GuardStatus } from "../../contracts/health";
import { POLL_INTERVAL_MS, POLL_MAX_BACKOFF_MS } from "../status/useStatusReport";

/** Decisões que o painel pede ao cca (o histórico mostra as mais novas primeiro). */
export const DECISIONS_LIMIT = 20;

/** De onde o painel lê. `readEnabled` e `readGuard` vêm das Configurações e da saúde; sem eles a linha fica "sem leitura". */
export interface AutoSwapSources {
  readonly port: AutoSwapPort;
  /** O ajuste `autoSwap` (ligada ou desligada). */
  readonly readEnabled?: () => Promise<Result<boolean>>;
  readonly readGuard?: () => Promise<Result<GuardStatus>>;
}

export interface AutoSwapData {
  readonly auto: AutoStatusExtended | null;
  readonly simulation: SimulationReport | null;
  readonly decisions: readonly DecisionEntry[];
  readonly enabled: boolean | null;
  readonly guard: GuardStatus | null;
}

export type AutoSwapState =
  | { readonly kind: "loading" }
  /** O cca instalado não oferece `auto-explain`: o painel dá lugar ao aviso (AC-39). */
  | { readonly kind: "outdated" }
  | { readonly kind: "error"; readonly error: CcaError }
  | { readonly kind: "ready"; readonly data: AutoSwapData; readonly stale: boolean };

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

const readValue = <T>(result: Result<T> | undefined): T | null => (result?.ok ? result.value : null);

/**
 * Lê o estado da troca automática com o mesmo ritmo da tela Contas: a cada minuto, só com a janela visível, sem
 * sobrepor leituras e com espera maior depois de falhas. Quatro leituras de cache, nenhuma mede de novo.
 */
export function useAutoSwap(
  sources: AutoSwapSources,
  options: { readonly pollMs?: number } = {},
): { readonly state: AutoSwapState; reload(): void } {
  const pollMs = options.pollMs ?? POLL_INTERVAL_MS;
  const [state, setState] = useState<AutoSwapState>({ kind: "loading" });
  const inFlight = useRef(false);
  const failures = useRef(0);
  const lastReadAt = useRef<number | null>(null);
  const alive = useRef(true);
  const { port, readEnabled, readGuard } = sources;

  const read = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const [auto, simulation, decisions, enabled, guard] = await Promise.all([
      port.readStatus(),
      port.readSimulation(),
      port.readDecisions(DECISIONS_LIMIT),
      readEnabled?.(),
      readGuard?.(),
    ]);
    inFlight.current = false;
    if (!alive.current) return;
    if (!decisions.ok && decisions.error.code === CcaErrorCode.Unsupported) {
      setState({ kind: "outdated" });
      return;
    }
    if (!auto.ok && !simulation.ok && !decisions.ok) {
      failures.current += 1;
      // Com uma leitura anterior boa, ela continua na tela (marcada como antiga); sem ela, vira erro.
      setState((previous) =>
        previous.kind === "ready" ? { ...previous, stale: true } : { kind: "error", error: auto.error },
      );
      return;
    }
    failures.current = 0;
    lastReadAt.current = Date.now();
    setState({
      kind: "ready",
      stale: false,
      data: {
        auto: readValue(auto),
        simulation: readValue(simulation),
        decisions: decisions.ok ? decisions.value.decisions : [],
        enabled: readValue(enabled),
        guard: readValue(guard),
      },
    });
  }, [port, readEnabled, readGuard]);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const wait = Math.min(pollMs * 2 ** failures.current, Math.max(POLL_MAX_BACKOFF_MS, pollMs));
      timer = setTimeout(async () => {
        if (isVisible()) await read();
        if (alive.current) schedule();
      }, wait);
    };
    void read();
    schedule();
    const onVisible = () => {
      if (!isVisible()) return;
      const age = lastReadAt.current === null ? Number.POSITIVE_INFINITY : Date.now() - lastReadAt.current;
      if (age >= pollMs) void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      alive.current = false;
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [read, pollMs]);

  const reload = useCallback(() => {
    setState((previous) => (previous.kind === "ready" ? previous : { kind: "loading" }));
    void read();
  }, [read]);

  return { state, reload };
}

/** Estado resumido para a linha da bandeja: lido uma vez a cada atualização do painel da bandeja. */
export interface AutoSwapLineState {
  readonly enabled: boolean | null;
  readonly mode: string | undefined;
  readonly nextCheckAt: string | null;
}

export function useAutoSwapLine(
  sources: Pick<AutoSwapSources, "port" | "readEnabled"> | undefined,
  refreshKey: number | null,
): AutoSwapLineState | null {
  const [line, setLine] = useState<AutoSwapLineState | null>(null);
  const port = sources?.port;
  const readEnabled = sources?.readEnabled;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey é o gatilho da nova leitura
  useEffect(() => {
    if (port === undefined) return;
    let current = true;
    void Promise.all([port.readStatus(), readEnabled?.()]).then(([auto, enabled]) => {
      if (!current) return;
      if (!auto.ok) return setLine(null);
      setLine({
        enabled: readValue(enabled),
        mode: auto.value.mode,
        nextCheckAt: auto.value.nextCheckAt,
      });
    });
    return () => {
      current = false;
    };
  }, [port, readEnabled, refreshKey]);
  return line;
}
