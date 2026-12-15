/** Ajustes do cca (`settings schema`, `settings get`, `settings set`, versão 1). Campos novos são ignorados. */
import { z } from "zod";

export const SettingKind = {
  Boolean: "boolean",
  Number: "number",
  Integer: "integer",
  Enum: "enum",
  Text: "text",
  /** Um programa e os argumentos dele (`notify.command`): lista de textos ou nenhum. */
  Command: "command",
} as const;
export type SettingKind = (typeof SettingKind)[keyof typeof SettingKind];

export const settingValueSchema = z.union([z.boolean(), z.number(), z.string()]);
export type SettingValue = z.infer<typeof settingValueSchema>;

/**
 * O programa de avisos (`kind: command`) chega do cca como lista de textos ou `null`. Para o resto da tela
 * continuar com valores simples, ele é lido como o texto JSON da lista, e "nenhum" como texto vazio.
 */
const ccaValueSchema = z
  .union([settingValueSchema, z.array(z.string()), z.null()])
  .transform((value): SettingValue => {
    if (value === null) return "";
    return Array.isArray(value) ? JSON.stringify(value) : value;
  });

/** A lista de argumentos de um valor `command` já lido, ou `null` quando não há programa. */
export function commandArgv(value: SettingValue | undefined): readonly string[] | null {
  if (typeof value !== "string" || value === "") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.length > 0 && parsed.every((item) => typeof item === "string")
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** O texto que se manda ao cca para um programa: a lista em JSON, ou `null` para tirá-lo. */
export function commandValueText(argv: readonly string[] | null): string {
  return argv === null || argv.length === 0 ? "null" : JSON.stringify(argv);
}

/** Quando a mudança exige a confirmação da pessoa: nunca, sempre, ou só para alguns valores. */
export const confirmationRuleSchema = z.union([
  z.literal("none"),
  z.literal("required"),
  z.object({ requiredFor: z.array(settingValueSchema) }),
  /** Todo valor pede o botão, menos estes (o programa de avisos: só tirá-lo, que é `null`, não pede). */
  z.object({ requiredUnless: z.array(ccaValueSchema) }),
]);
export type ConfirmationRule = z.infer<typeof confirmationRuleSchema>;

/** Limite que o cca pode mandar como número, como `null` (sem limite) ou nem mandar: vira número ou ausente. */
const optionalBound = z
  .number()
  .nullish()
  .transform((bound) => bound ?? undefined)
  .optional();

export const settingSpecSchema = z.object({
  key: z.string().min(1),
  group: z.string(),
  /** Um tipo novo que o app não conhece vira texto somente de leitura ("avançado"). */
  kind: z.string(),
  description: z.string(),
  default: ccaValueSchema,
  min: z.number().optional(),
  /** `null` quando o cca diz que não há máximo (as janelas da semana): a tela o lê como ausente. */
  max: optionalBound,
  /** Passo do campo numérico (as janelas da semana andam de 5 em 5 horas). */
  step: z.number().positive().optional(),
  values: z.array(z.string()).optional(),
  confirmation: confirmationRuleSchema,
});
export type SettingSpec = z.infer<typeof settingSpecSchema>;

export const settingsSchemaReportSchema = z.object({
  version: z.literal(1),
  settings: z.array(settingSpecSchema),
});

export const settingEntrySchema = z.object({
  key: z.string().min(1),
  value: ccaValueSchema,
  default: ccaValueSchema,
  isDefault: z.boolean(),
  /** Só quando uma variável de ambiente força outro valor para o processo do cca (`burnExpiring`, `autoMode`). */
  effective: settingValueSchema.optional(),
});
export type SettingEntry = z.infer<typeof settingEntrySchema>;

export const settingsValuesReportSchema = z.object({
  version: z.literal(1),
  settings: z.array(settingEntrySchema),
});

export const settingChangeSchema = z.object({
  version: z.literal(1),
  key: z.string(),
  value: ccaValueSchema,
  previous: ccaValueSchema,
  changed: z.boolean(),
});
export type SettingChange = z.infer<typeof settingChangeSchema>;

/** Resposta de `auto|guard install-schedule`, `router install` e dos comandos de remover. */
export const scheduleResultSchema = z.object({
  version: z.literal(1),
  ok: z.boolean(),
  messages: z.array(z.string()).optional(),
});

export const ScheduleTarget = { Auto: "auto", Guard: "guard", Router: "router" } as const;
export type ScheduleTarget = (typeof ScheduleTarget)[keyof typeof ScheduleTarget];

/** Nomes que o `capabilities` usa para estas funções. */
export const SETTINGS_FEATURE = "settings-json";
export const SCHEDULER_FEATURE = "scheduler-json";
/** `notify.command`, `notify status` e `notify test`: a seção "Para onde vão os avisos". */
export const NOTIFY_CONFIG_FEATURE = "notify-config";
/** A troca automática vem ligada quando não há arquivo, e o `autoSwap` tem padrão ligado no schema. */
export const AUTO_DEFAULT_ON_FEATURE = "auto-default-on";
export const NOTIFY_COMMAND_KEY = "notify.command";
/** Chaves que as funções novas do cca acrescentam (docs/contract-cca.md). */
export const SettingKey = {
  WeekExpiryEnabled: "weekExpiryEnabled",
  HarvestWeekHours: "harvestWeekHours",
  NearResetWeekHours: "nearResetWeekHours",
  AutoMode: "autoMode",
  NotifyOnly: "notifyOnly",
  RespectManualMinutes: "respectManualMinutes",
  BalanceSpreadPoints: "balance.spreadPoints",
  BalanceFloorPercent: "balance.floorPercent",
  BalanceWeekWeight: "balance.weekWeight",
  MinRunwayMinutes: "minRunwayMinutes",
  AutoSwap: "autoSwap",
  NotifyCommand: NOTIFY_COMMAND_KEY,
  NotifyChannel: "notify.channel",
  NotifyDialogTimeout: "notify.dialogTimeoutSeconds",
} as const;
export const NotifyKindKey = {
  Swap: "notify.kinds.swap",
  Refusal: "notify.kinds.refusal",
  GuardPause: "notify.kinds.guardPause",
  Alarm: "notify.kinds.alarm",
} as const;
export type SettingKey = (typeof SettingKey)[keyof typeof SettingKey];

/** As janelas da semana são múltiplos de 5 horas, de 5 em diante e sem máximo; o padrão é 15 horas. */
export const WEEK_WINDOW_STEP_HOURS = 5;
export const WEEK_WINDOW_DEFAULT_HOURS = 15;
