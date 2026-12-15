/**
 * Portas da troca automática explicada e da prioridade: só leitura. Iniciar, estender e encerrar uma prioridade são
 * `AccountOperation`s (`priority-start`, `priority-extend`, `priority-stop`) e passam por `AccountGateway.run`,
 * com a confirmação por botão no início. Tudo o que volta do nativo é validado; um cca sem a função pedida chega como
 * `cca-version-unsupported`, e a tela diz "atualize o cca" (AC-31).
 */
import {
  autoStatusExtendedSchema,
  decisionsReportSchema,
  simulationReportSchema,
} from "../contracts/autoSwap";
import { CcaErrorCode } from "../contracts/errors";
import type { AutoSwapPort, PriorityPort, Result } from "../contracts/gateway";
import { priorityStatusSchema } from "../contracts/priority";
import { callNative } from "./call";
import { type NativeInvoke, nativeInvoke } from "./runtime";

const MIN_DECISIONS = 1;
const MAX_DECISIONS = 200;

const invalidInput = <T>(): Result<T> => ({
  ok: false,
  error: { code: CcaErrorCode.CommandFailed, detail: null, ccaCode: "invalid-input" },
});

export function createAutoSwapPort(invoke: NativeInvoke = nativeInvoke): AutoSwapPort {
  return {
    readDecisions: (limit) =>
      Number.isInteger(limit) && limit >= MIN_DECISIONS && limit <= MAX_DECISIONS
        ? callNative(invoke, "cca_auto_decisions", decisionsReportSchema, { limit })
        : Promise.resolve(invalidInput()),
    readStatus: () => callNative(invoke, "cca_read", autoStatusExtendedSchema, { reading: "auto-status" }),
    readSimulation: (options) =>
      callNative(invoke, "cca_auto_simulate", simulationReportSchema, { with: options?.with ?? null }),
  };
}

export function createPriorityPort(invoke: NativeInvoke = nativeInvoke): PriorityPort {
  return {
    readStatus: () => callNative(invoke, "cca_read", priorityStatusSchema, { reading: "priority-status" }),
  };
}
