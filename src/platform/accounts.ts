/** Ponta da tela para cadastro, troca e gerência de contas. Valida tudo o que volta do nativo. */
import { Channel } from "@tauri-apps/api/core";
import { z } from "zod";
import { claudeProbeSchema, sessionEndSchema, sessionEventSchema } from "../contracts/accounts";
import { type CcaError, CcaErrorCode } from "../contracts/errors";
import type { AccountGateway, Result } from "../contracts/gateway";
import { toCcaError } from "./cca";
import { type NativeInvoke, nativeInvoke } from "./runtime";

/** O canal de eventos do nativo: do lado da tela, só se atribui `onmessage`. */
export interface EventChannel {
  onmessage: (message: unknown) => void;
}
export type ChannelFactory = () => EventChannel;

const badOutput: CcaError = { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null };

export function createAccountGateway(
  invoke: NativeInvoke = nativeInvoke,
  createChannel: ChannelFactory = () => new Channel<unknown>(),
): AccountGateway {
  async function call<T>(
    command: string,
    schema: z.ZodType<T>,
    args?: Record<string, unknown>,
  ): Promise<Result<T>> {
    let raw: unknown;
    try {
      raw = await invoke(command, args);
    } catch (rejection) {
      return { ok: false, error: toCcaError(rejection) };
    }
    const parsed = schema.safeParse(raw);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: badOutput };
  }

  /** Comandos de controle: só dizem se havia uma conversa para receber. Qualquer falha é "não". */
  async function control(command: string, args: Record<string, unknown>): Promise<boolean> {
    try {
      return z.boolean().parse(await invoke(command, args));
    } catch {
      return false;
    }
  }

  return {
    run: (operation, onEvent) => {
      const channel = createChannel();
      channel.onmessage = (message) => {
        const parsed = sessionEventSchema.safeParse(message);
        if (parsed.success) onEvent(parsed.data);
      };
      return call("account_session_start", sessionEndSchema, { operation, onEvent: channel });
    },
    decide: (requestId, approve, method) => control("account_session_decide", { requestId, approve, method }),
    submitCode: (code) => control("account_session_code", { code }),
    cancel: () => control("account_session_cancel", {}),
    openBrowser: (url) => control("account_open_browser", { url }),
    probeClaude: () => call("claude_probe", claudeProbeSchema),
  };
}
