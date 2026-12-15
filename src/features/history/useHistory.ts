import { useCallback, useEffect, useState } from "react";
import type { CcaError } from "../../contracts/errors";
import type { StatusGateway } from "../../contracts/gateway";
import type { SwapRecord } from "../../contracts/swapLog";
import type { InsightsPort } from "../../platform/history";

export type HistoryState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: CcaError }
  | {
      readonly status: "ready";
      readonly records: readonly SwapRecord[];
      /** Nome de cada conta pelo id, quando o `status` as conhece; o id é o que sobra para uma conta removida. */
      readonly labels: Readonly<Record<string, string>>;
    };

/** Lê o diário de trocas e, à parte, os nomes das contas (a falta deles não impede o histórico). */
export function useHistory(insights: Pick<InsightsPort, "readSwapLog">, status: StatusGateway) {
  const [state, setState] = useState<HistoryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt é o gatilho da nova leitura
  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    Promise.all([insights.readSwapLog(), status.readStatus({ live: false })]).then(([log, report]) => {
      if (!current) return;
      if (!log.ok) return setState({ status: "error", error: log.error });
      const labels = report.ok
        ? Object.fromEntries(report.value.accounts.map((account) => [account.id, account.label]))
        : {};
      setState({ status: "ready", records: log.value, labels });
    });
    return () => {
      current = false;
    };
  }, [insights, status, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, reload };
}
