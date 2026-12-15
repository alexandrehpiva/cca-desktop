/** Chamada ao lado nativo com resposta validada: o que não bate com o contrato vira `bad-output`, sem inventar. */
import type { z } from "zod";
import { CcaErrorCode } from "../contracts/errors";
import type { Result } from "../contracts/gateway";
import { toCcaError } from "./cca";
import type { NativeInvoke } from "./runtime";

export async function callNative<T>(
  invoke: NativeInvoke,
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
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null } };
}
