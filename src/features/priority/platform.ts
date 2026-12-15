/** Peças de fora que a prioridade usa: a porta de leitura e a pergunta "a troca automática está ligada?". */
import { settingsValuesReportSchema } from "../../contracts/ccaSettings";
import { CcaErrorCode } from "../../contracts/errors";
import type { PriorityPort, Result } from "../../contracts/gateway";
import { createPriorityPort } from "../../platform/autoswap";
import { callNative } from "../../platform/call";
import { type NativeInvoke, nativeInvoke } from "../../platform/runtime";

/** A chave do ajuste que liga a troca automática (`cca settings get`). */
const AUTO_SWAP_KEY = "autoSwap";
/** A chave do ajuste que diz o que o cca faz com as sessões que um limite parou, e o valor que as retoma. */
const WAKE_MODE_KEY = "wake.mode";
const WAKE_RESUME = "resume";

/** O que a prioridade precisa saber dos ajustes do cca. */
export interface PrioritySettings {
  /** Se a troca automática está ligada. */
  readonly autoSwap: boolean;
  /** Se o cca retoma sozinho as sessões paradas; `null` quando o cca não informou o ajuste. */
  readonly wakeResumes: boolean | null;
}

export interface PriorityDeps {
  readonly port: PriorityPort;
  /** Os ajustes de que a prioridade depende; uma leitura que falha vira erro e a tela não bloqueia nada. */
  readSettings(): Promise<Result<PrioritySettings>>;
  /** Fuso para mostrar o horário do fim; sem ele, o do computador. */
  readonly timeZone?: string;
  /** De quanto em quanto tempo relê a prioridade. */
  readonly pollMs?: number;
}

export function createPriorityDeps(invoke: NativeInvoke = nativeInvoke): PriorityDeps {
  return {
    port: createPriorityPort(invoke),
    readSettings: async () => {
      const result = await callNative(invoke, "cca_read", settingsValuesReportSchema, {
        reading: "settings-get",
      });
      if (!result.ok) return result;
      const entry = result.value.settings.find((setting) => setting.key === AUTO_SWAP_KEY);
      if (entry === undefined || typeof entry.value !== "boolean") {
        return { ok: false, error: { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null } };
      }
      const wake = result.value.settings.find((setting) => setting.key === WAKE_MODE_KEY);
      return {
        ok: true,
        value: {
          autoSwap: entry.value,
          wakeResumes: typeof wake?.value === "string" ? wake.value === WAKE_RESUME : null,
        },
      };
    },
  };
}
