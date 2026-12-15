/** Única ponta da tela que fala com o lado nativo para ler o cca. Valida tudo o que volta. */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { type CcaError, CcaErrorCode } from "../contracts/errors";
import type { Result, StatusGateway, UsageGateway } from "../contracts/gateway";
import {
  AUTO_EXPLAIN_FEATURE,
  AUTO_MODES_FEATURE,
  PRIORITY_FEATURE,
  WEEK_EXPIRY_FEATURE,
} from "../contracts/health";
import { statusReportSchema } from "../contracts/status";
import { usageReportSchema } from "../contracts/usage";

export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

/** Funções que o app pede ao cca, pelos nomes que o cca informa. */
export const CcaFeature = {
  AccountEvents: "account-events",
  AccountManage: "account-manage",
  AppConfirm: "app-confirm",
  SwapJson: "swap-json",
  SettingsJson: "settings-json",
  UsageTokens: "usage-tokens",
  AutoExplain: AUTO_EXPLAIN_FEATURE,
  WeekExpiry: WEEK_EXPIRY_FEATURE,
  AutoModes: AUTO_MODES_FEATURE,
  Priority: PRIORITY_FEATURE,
} as const;
export type CcaFeature = (typeof CcaFeature)[keyof typeof CcaFeature];

const compatibilitySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("current"), ccaVersion: z.string(), features: z.array(z.string()) }),
  z.object({ kind: z.literal("legacy") }),
]);
/** `legacy`: o cca instalado é antigo; só a leitura do painel é segura (AC-31). */
export type Compatibility = z.infer<typeof compatibilitySchema>;

const ccaErrorSchema = z.object({
  code: z.enum(CcaErrorCode),
  detail: z.string().nullable(),
  ccaCode: z.string().nullable(),
});

export function offers(compatibility: Compatibility, feature: CcaFeature): boolean {
  return compatibility.kind === "current" && compatibility.features.includes(feature);
}

/** Tudo o que não é um erro tipado do nativo vira `bad-output`, sem repassar texto desconhecido. */
export function toCcaError(rejection: unknown): CcaError {
  const parsed = ccaErrorSchema.safeParse(rejection);
  return parsed.success ? parsed.data : { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null };
}

export interface CcaGateway extends StatusGateway, UsageGateway {
  probeCompatibility(): Promise<Result<Compatibility>>;
  /** Distribuições do WSL (Windows); vazio nos demais sistemas. */
  listDistributions(): Promise<Result<readonly string[]>>;
  /** Guarda a escolha da pessoa; vazio volta ao automático. */
  chooseEnvironment(choice: {
    readonly executable: string | null;
    readonly distribution: string | null;
  }): Promise<Result<void>>;
}

export function createCcaGateway(invoke: Invoke = tauriInvoke): CcaGateway {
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
    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, error: { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null } };
  }

  return {
    readStatus: ({ live }) => call("cca_status", statusReportSchema, { live }),
    readUsage: ({ from, to, refresh = true }) =>
      call("cca_usage_tokens", usageReportSchema, { from, to, refresh }),
    probeCompatibility: () => call("cca_probe", compatibilitySchema),
    listDistributions: () => call("cca_list_distributions", z.array(z.string())),
    chooseEnvironment: (choice) =>
      call("cca_choose_environment", z.null().or(z.undefined()), { ...choice }).then((result) =>
        result.ok ? { ok: true, value: undefined } : result,
      ),
  };
}
