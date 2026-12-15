/** Porta do "abrir ao iniciar o computador". O registro no sistema é feito pelo lado nativo; a tela só liga e desliga. */
import { z } from "zod";
import { type NativeInvoke, nativeInvoke } from "./runtime";

export type StartupResult = { readonly ok: true; readonly enabled: boolean } | { readonly ok: false };

export interface StartupGateway {
  /** Está registrado para abrir ao entrar na sessão? */
  isEnabled(): Promise<StartupResult>;
  /** Liga ou desliga; o valor devolvido é o que o sistema confirmou, não o que se pediu. */
  setEnabled(enabled: boolean): Promise<StartupResult>;
}

export function createStartupGateway(invoke: NativeInvoke = nativeInvoke): StartupGateway {
  async function call(command: string, args?: Record<string, unknown>): Promise<StartupResult> {
    try {
      const parsed = z.boolean().safeParse(await invoke(command, args));
      return parsed.success ? { ok: true, enabled: parsed.data } : { ok: false };
    } catch {
      return { ok: false };
    }
  }
  return {
    isEnabled: () => call("startup_status"),
    setEnabled: (enabled) => call("startup_set", { enabled }),
  };
}
