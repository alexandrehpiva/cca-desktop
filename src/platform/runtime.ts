/** Escolha do canal com o lado nativo: dentro do app é o Tauri; fora dele (navegador de desenvolvimento) não há nativo. */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";

export type NativeInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export function isNativeRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const nativeInvoke: NativeInvoke = tauriInvoke;
