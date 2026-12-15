import { useCallback, useEffect, useState } from "react";
import type { CcaError } from "../../contracts/errors";
import type { InsightsPort } from "../../platform/history";
import { describeHealth, type HealthItem } from "./model";

export type HealthLoad =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: CcaError }
  | { readonly status: "ready"; readonly items: readonly HealthItem[]; readonly readAt: Date };

const clockNow = () => new Date();

/** Lê o estado dos três serviços ao abrir e quando a pessoa pede de novo. */
export function useHealth(port: Pick<InsightsPort, "readHealth">, now: () => Date = clockNow) {
  const [state, setState] = useState<HealthLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt é o gatilho da nova leitura
  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    port.readHealth().then((reading) => {
      if (!current) return;
      const failures = [reading.schedule, reading.guard, reading.router].flatMap((part) =>
        part.ok ? [] : [part.error],
      );
      // Só vira tela de erro quando nada foi lido: um item ilegível aparece como "sem leitura" na lista.
      const first = failures[0];
      if (failures.length === 3 && first !== undefined) return setState({ status: "error", error: first });
      setState({ status: "ready", items: describeHealth(reading), readAt: now() });
    });
    return () => {
      current = false;
    };
  }, [port, attempt, now]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, reload };
}
