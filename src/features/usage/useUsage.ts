import { useCallback, useEffect, useState } from "react";
import type { CcaError } from "../../contracts/errors";
import { CcaErrorCode } from "../../contracts/errors";
import type { UsageReport } from "../../contracts/usage";
import { CcaFeature, type CcaGateway, offers } from "../../platform/cca";

export const UsageStatus = {
  Loading: "loading",
  Upgrade: "upgrade",
  Error: "error",
  Ready: "ready",
} as const;

export type UsageState =
  | { readonly status: typeof UsageStatus.Loading }
  | { readonly status: typeof UsageStatus.Upgrade }
  | { readonly status: typeof UsageStatus.Error; readonly error: CcaError }
  | { readonly status: typeof UsageStatus.Ready; readonly report: UsageReport };

export type UsagePort = Pick<CcaGateway, "probeCompatibility" | "readUsage">;

/**
 * Lê o consumo do período. Antes pergunta ao cca se ele conta tokens: um cca antigo vira o estado "atualize",
 * sem tentar adivinhar o formato (AC-31). `reload` lê de novo, inclusive os arquivos de sessão novos.
 */
export function useUsage(port: UsagePort, range: { readonly from: string; readonly to: string }) {
  const [state, setState] = useState<UsageState>({ status: UsageStatus.Loading });
  const [attempt, setAttempt] = useState(0);
  const { from, to } = range;

  // `attempt` só serve para ler de novo quando a pessoa pede.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt é o gatilho da nova leitura
  useEffect(() => {
    let current = true;
    setState({ status: UsageStatus.Loading });
    (async () => {
      const probe = await port.probeCompatibility();
      if (!current) return;
      if (!probe.ok) return setState({ status: UsageStatus.Error, error: probe.error });
      if (!offers(probe.value, CcaFeature.UsageTokens)) return setState({ status: UsageStatus.Upgrade });
      const result = await port.readUsage({ from, to });
      if (!current) return;
      if (result.ok) return setState({ status: UsageStatus.Ready, report: result.value });
      setState(
        result.error.code === CcaErrorCode.Unsupported
          ? { status: UsageStatus.Upgrade }
          : { status: UsageStatus.Error, error: result.error },
      );
    })();
    return () => {
      current = false;
    };
  }, [port, from, to, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, reload };
}
