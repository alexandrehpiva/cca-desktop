/** Porta das configurações: lê o que o cca oferece, grava ajustes e política e troca agendamentos. */
import { z } from "zod";
import type { SessionEnd } from "../contracts/accounts";
import {
  commandValueText,
  NOTIFY_COMMAND_KEY,
  type ScheduleTarget,
  type SettingChange,
  type SettingEntry,
  type SettingSpec,
  type SettingValue,
  scheduleResultSchema,
  settingChangeSchema,
  settingsSchemaReportSchema,
  settingsValuesReportSchema,
} from "../contracts/ccaSettings";
import { type ConfirmationPort, ConfirmDecision } from "../contracts/confirmation";
import { type CcaError, CcaErrorCode } from "../contracts/errors";
import type { AccountGateway, Result } from "../contracts/gateway";
import {
  type NotifyStatus,
  type NotifyTest,
  notifyStatusSchema,
  notifyTestSchema,
} from "../contracts/notify";
import { type Policy, policySavedSchema, policySchema } from "../contracts/policy";
import { callNative } from "./call";
import type { Compatibility } from "./cca";
import { type NativeInvoke, nativeInvoke } from "./runtime";

export interface SettingsPort {
  probeCompatibility(): Promise<Result<Compatibility>>;
  readSchema(): Promise<Result<readonly SettingSpec[]>>;
  readValues(): Promise<Result<readonly SettingEntry[]>>;
  /**
   * Grava um ajuste. O cca valida antes de escrever; se o ajuste dá mais poder a ele, a pergunta dele passa
   * por `confirmation` e só segue se a pessoa aprovar. Uma gravação por vez. Quem confirma é a conversa de
   * contas do nativo (operação `settings-set`): o nonce fica lá e a tela só vê o número do pedido.
   */
  setSetting(
    key: string,
    value: SettingValue,
    confirmation: ConfirmationPort,
  ): Promise<Result<SettingChange>>;
  /**
   * Grava o programa de avisos (`notify.command`): a lista de textos, ou `null` para tirá-lo (sem confirmação).
   * Com programa, a pergunta do cca passa por `confirmation` com o resumo dele. Recusa de valor volta como
   * `invalid-value` e o texto do cca em `detail`, só para o app reconhecer o motivo (nunca é mostrado cru).
   */
  setNotifyCommand(
    argv: readonly string[] | null,
    confirmation: ConfirmationPort,
  ): Promise<Result<SettingChange>>;
  /** Por onde um aviso iria agora (`notify status`): só leitura, não envia nada. */
  readNotifyStatus(): Promise<Result<NotifyStatus>>;
  /** Manda um aviso de teste pelo caminho de verdade (`notify test`); não precisa de confirmação. */
  testNotification(): Promise<Result<NotifyTest>>;
  readPolicy(): Promise<Result<Policy>>;
  savePolicy(policy: Policy): Promise<Result<{ readonly folderRules: number }>>;
  changeSchedule(target: ScheduleTarget, install: boolean): Promise<Result<{ readonly ok: boolean }>>;
}

const compatibilitySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("current"), ccaVersion: z.string(), features: z.array(z.string()) }),
  z.object({ kind: z.literal("legacy") }),
]);

const failure = (code: CcaErrorCode, ccaCode: string | null): CcaError => ({ code, detail: null, ccaCode });

/** Como a conversa terminou, na forma que as Configurações já entendem (`not-confirmed` é "não permitiu"). */
function resultOf<T>(end: Result<SessionEnd>, schema: z.ZodType<T>): Result<T> {
  if (!end.ok) return end;
  switch (end.value.status) {
    case "completed": {
      const parsed = schema.safeParse(end.value.result);
      return parsed.success
        ? { ok: true, value: parsed.data }
        : { ok: false, error: failure(CcaErrorCode.BadOutput, null) };
    }
    case "cancelled":
      return { ok: false, error: failure(CcaErrorCode.CommandFailed, "not-confirmed") };
    case "timed-out":
      return { ok: false, error: failure(CcaErrorCode.TimedOut, null) };
    case "failed":
      return { ok: false, error: failure(CcaErrorCode.CommandFailed, end.value.ccaCode) };
  }
}

export function createSettingsPort(
  accounts: AccountGateway,
  invoke: NativeInvoke = nativeInvoke,
): SettingsPort {
  /** Uma gravação de ajuste: a pergunta do cca passa pela janela de confirmação e só segue se a pessoa aprovar. */
  const runSetting = async (
    key: string,
    value: string,
    confirmation: ConfirmationPort,
  ): Promise<Result<SessionEnd>> => {
    const asking = new AbortController();
    try {
      return await accounts.run({ kind: "settings-set", key, value }, (event) => {
        if (event.kind !== "confirm-required") return;
        void (async () => {
          const decision = await confirmation
            .confirm(
              {
                action: event.action,
                summary: event.summary,
                method: event.method,
                timeoutSeconds: event.timeoutSeconds,
              },
              asking.signal,
            )
            .catch(() => ConfirmDecision.Deny);
          await accounts.decide(event.requestId, decision === ConfirmDecision.Approve, event.method);
        })();
      });
    } finally {
      // A conversa acabou (resposta, prazo ou falha): uma janela ainda aberta já não vale.
      asking.abort();
    }
  };
  return {
    probeCompatibility: () => callNative(invoke, "cca_probe", compatibilitySchema),
    readSchema: async () => {
      const result = await callNative(invoke, "cca_read", settingsSchemaReportSchema, {
        reading: "settings-schema",
      });
      return result.ok ? { ok: true, value: result.value.settings } : result;
    },
    readValues: async () => {
      const result = await callNative(invoke, "cca_read", settingsValuesReportSchema, {
        reading: "settings-get",
      });
      return result.ok ? { ok: true, value: result.value.settings } : result;
    },
    setSetting: async (key, value, confirmation) =>
      resultOf(await runSetting(key, String(value), confirmation), settingChangeSchema),
    setNotifyCommand: async (argv, confirmation) => {
      const end = await runSetting(NOTIFY_COMMAND_KEY, commandValueText(argv), confirmation);
      // O motivo da recusa só vem na frase do cca: vai em `detail` para a tela reconhecer.
      if (end.ok && end.value.status === "failed" && end.value.ccaCode === "invalid-value") {
        return {
          ok: false,
          error: { code: CcaErrorCode.CommandFailed, detail: end.value.message, ccaCode: "invalid-value" },
        };
      }
      return resultOf(end, settingChangeSchema);
    },
    readNotifyStatus: () => callNative(invoke, "cca_read", notifyStatusSchema, { reading: "notify-status" }),
    testNotification: () => callNative(invoke, "cca_read", notifyTestSchema, { reading: "notify-test" }),
    readPolicy: () => callNative(invoke, "cca_read", policySchema, { reading: "policy" }),
    savePolicy: async (policy) => {
      const { isProposal: _proposal, ...saved } = policy;
      // Trocar a política não deve pedir confirmação; se o cca pedir mesmo assim, a resposta é não.
      const end = await accounts.run({ kind: "policy-set", policy: saved }, (event) => {
        if (event.kind === "confirm-required") void accounts.decide(event.requestId, false, event.method);
      });
      const result = resultOf(end, policySavedSchema);
      return result.ok ? { ok: true, value: { folderRules: result.value.folderRules } } : result;
    },
    changeSchedule: async (target, install) => {
      const result = await callNative(invoke, "cca_schedule", scheduleResultSchema, { target, install });
      return result.ok ? { ok: true, value: { ok: result.value.ok } } : result;
    },
  };
}
