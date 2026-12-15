/** Porta do histórico e da saúde: só leitura. */
import type { z } from "zod";
import type { Result } from "../contracts/gateway";
import {
  type AutoStatus,
  autoStatusSchema,
  type GuardStatus,
  guardStatusSchema,
  type RouterStatus,
  routerStatusSchema,
} from "../contracts/health";
import { type SwapRecord, swapLogSchema } from "../contracts/swapLog";
import { callNative } from "./call";
import { type NativeInvoke, nativeInvoke } from "./runtime";

export interface HealthReading {
  readonly schedule: Result<AutoStatus>;
  readonly guard: Result<GuardStatus>;
  readonly router: Result<RouterStatus>;
}

export interface InsightsPort {
  readSwapLog(): Promise<Result<readonly SwapRecord[]>>;
  /** Cada parte falha sozinha: um roteador ilegível não esconde o estado do vigia. */
  readHealth(): Promise<HealthReading>;
}

export function createInsightsPort(invoke: NativeInvoke = nativeInvoke): InsightsPort {
  const read = <T>(reading: string, schema: z.ZodType<T>) =>
    callNative(invoke, "cca_read", schema, { reading });
  return {
    readSwapLog: () => read("swap-log", swapLogSchema),
    readHealth: async () => {
      const [schedule, guard, router] = await Promise.all([
        read("auto-status", autoStatusSchema),
        read("guard-status", guardStatusSchema),
        read("router-status", routerStatusSchema),
      ]);
      return { schedule, guard, router };
    },
  };
}
