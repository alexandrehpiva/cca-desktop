/**
 * Lado nativo de mentirinha só para rodar a tela no navegador (pnpm dev), sem o Tauri.
 * Responde aos mesmos comandos do nativo com o formato do contrato, para a tela e o gateway
 * rodarem por inteiro; nunca entra no app instalado nem lê nada do computador.
 * Variantes pelo endereço: ?fixture=states|single|empty|error e ?delay=<ms> (demora da medição).
 * A troca automática explicada e a prioridade: ?demo=autoswap&state=<estado> (estados em autoSwapDemo.ts).
 */
import type { NativeInvoke } from "../platform/runtime";
import { createAccountsFixture, type FixtureWorld, Scenario } from "./accountsFixture";
import { createAutoSwapDemo, resolveAutoSwapState } from "./autoSwapDemo";
import { measuredAgain, SampleVariant, sampleReport } from "./statusSample";

/** As alturas que o painel pediu ao nativo, na ordem (só no navegador de desenvolvimento). */
interface PanelFitProbe extends Window {
  __panelFit?: unknown[];
}

export function createFixtureInvoke(search: string = window.location.search): NativeInvoke {
  const params = new URLSearchParams(search);
  const fixture = params.get("fixture") ?? SampleVariant.States;
  const delay = Number(params.get("delay") ?? 1200);
  let report = sampleReport(
    new Date(),
    fixture === "error" ? SampleVariant.States : (fixture as SampleVariant),
  );
  const world: FixtureWorld = {
    get report() {
      return report;
    },
    set report(next) {
      report = next;
    },
  };
  const accounts = createAccountsFixture(world, search);
  const autoSwapState = resolveAutoSwapState(search);
  const autoSwap = autoSwapState === null ? null : createAutoSwapDemo(autoSwapState);
  let startupEnabled = false;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  return async (command, args) => {
    const served = autoSwap === null ? undefined : await autoSwap.handle(command, args);
    if (served !== undefined) return served;
    switch (command) {
      case "cca_status": {
        if (fixture === "error") throw { code: "cca-not-installed", detail: null, ccaCode: null };
        if (args?.live === true) {
          await sleep(delay);
          report = measuredAgain(report, new Date());
        }
        return report;
      }
      case "cca_probe":
        return accounts.scenario === Scenario.OldCca
          ? { kind: "legacy" }
          : {
              kind: "current",
              ccaVersion: "0.6.0",
              features: autoSwap === null ? accounts.features : autoSwap.features(accounts.features),
            };
      case "startup_status":
        return startupEnabled;
      case "startup_set":
        startupEnabled = args?.enabled === true;
        return startupEnabled;
      case "panel_fit":
        // O navegador não tem janela para redimensionar: guarda o pedido para a captura de tela e os testes lerem.
        (window as PanelFitProbe).__panelFit = [
          ...((window as PanelFitProbe).__panelFit ?? []),
          args?.height,
        ];
        return true;
      case "panel_open_main":
        window.location.hash = "#/accounts";
        return true;
      default: {
        const handled = await accounts.handle(command, args);
        if (handled === undefined) throw new Error(`unknown command ${command}`);
        return handled;
      }
    }
  };
}
