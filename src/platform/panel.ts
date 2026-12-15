/** Porta do painel compacto da bandeja: a tela pede para abrir a janela completa; o nativo cuida das janelas. */
import { z } from "zod";
import { type NativeInvoke, nativeInvoke } from "./runtime";

export interface PanelGateway {
  /** Mostra a janela completa e esconde o painel compacto. Devolve false se não foi possível. */
  openMainWindow(): Promise<boolean>;
  /**
   * Pede ao nativo a altura (pixels lógicos) que o conteúdo ocupa. A janela cresce até ela e para na área útil
   * da tela; passando disso, quem rola é o corpo do painel. Devolve false se o nativo não aplicou.
   */
  fitHeight(height: number): Promise<boolean>;
}

export function createPanelGateway(invoke: NativeInvoke = nativeInvoke): PanelGateway {
  return {
    openMainWindow: async () => {
      try {
        return z.boolean().parse(await invoke("panel_open_main"));
      } catch {
        return false;
      }
    },
    fitHeight: async (height) => {
      try {
        return z.boolean().parse(await invoke("panel_fit", { height }));
      } catch {
        return false;
      }
    },
  };
}
