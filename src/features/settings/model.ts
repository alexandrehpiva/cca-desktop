/** Ajustes do cca como o app os mostra: seção de cada chave, rascunho, validação e o que pede confirmação. */
import { SettingKey, SettingKind, type SettingSpec, type SettingValue } from "../../contracts/ccaSettings";

/** Seções da tela. Uma chave que o app não conhece cai em `Advanced`, com o valor lido. */
export const SettingsSection = {
  /** O interruptor geral da troca automática. */
  Auto: "auto",
  /** Modo e os campos do Balancear: desenhados pelo seletor de modo, não pela lista de campos. */
  Mode: "mode",
  /** Quando sair da conta em uso. */
  Leave: "leave",
  /** Para onde ir. */
  Destination: "destination",
  /** A semana que está para expirar. */
  Week: "week",
  /** Minha escolha manual. */
  Manual: "manual",
  /** Ritmo e avisos da troca automática. */
  Pace: "pace",
  Wake: "wake",
  CcaNotices: "cca-notices",
  Advanced: "advanced",
} as const;
export type SettingsSection = (typeof SettingsSection)[keyof typeof SettingsSection];

/** Chaves de cada seção, na ordem da tela; o resto do schema vai para "avançado". */
const LAYOUT: Readonly<Record<Exclude<SettingsSection, "advanced">, readonly string[]>> = {
  [SettingsSection.Auto]: ["autoSwap"],
  [SettingsSection.Mode]: [
    "autoMode",
    "notifyOnly",
    "balance.spreadPoints",
    "balance.floorPercent",
    "balance.weekWeight",
  ],
  [SettingsSection.Leave]: [
    "thresholdPercent",
    "ceilingPercent",
    "projectionHorizonMinutes",
    "projectionSafetyFactor",
    "minMinutesBetweenSwaps",
  ],
  [SettingsSection.Destination]: [
    "preferClass",
    "minCandidateSlackPercent",
    "minRunwayMinutes",
    "minDestinationGainPercent",
    "returnMarginPercent",
    "moveToFirstReturn",
  ],
  [SettingsSection.Week]: [
    "weekExpiryEnabled",
    "harvestWeekHours",
    "burnExpiring",
    "harvestMinSlackPercent",
    "nearResetWeekHours",
  ],
  [SettingsSection.Manual]: ["respectManualMinutes"],
  [SettingsSection.Pace]: ["checkMinSeconds", "checkMaxSeconds", "unmeasuredSwapRounds"],
  [SettingsSection.Wake]: ["wake.mode", "wake.maxSessions", "wake.prompt"],
  [SettingsSection.CcaNotices]: [
    "notify.channel",
    "notify.kinds.swap",
    "notify.kinds.refusal",
    "notify.kinds.guardPause",
    "notify.kinds.alarm",
    "notify.dialogTimeoutSeconds",
    "notify.command",
  ],
};

/** Grupos do schema do cca que são da troca automática: todos os ajustes deles têm texto de ajuda no app. */
export const AUTO_SWAP_GROUPS: readonly string[] = ["auto-swap", "smart-swap"];

export function isAutoSwapSpec(spec: SettingSpec): boolean {
  return AUTO_SWAP_GROUPS.includes(spec.group);
}

export function groupSpecs(specs: readonly SettingSpec[]): Readonly<Record<SettingsSection, SettingSpec[]>> {
  const byKey = new Map(specs.map((spec) => [spec.key, spec]));
  const placed = new Set<string>();
  const pick = (section: Exclude<SettingsSection, "advanced">) =>
    LAYOUT[section].flatMap((key) => {
      const spec = byKey.get(key);
      if (spec === undefined) return [];
      placed.add(key);
      return [spec];
    });
  return {
    [SettingsSection.Auto]: pick(SettingsSection.Auto),
    [SettingsSection.Mode]: pick(SettingsSection.Mode),
    [SettingsSection.Leave]: pick(SettingsSection.Leave),
    [SettingsSection.Destination]: pick(SettingsSection.Destination),
    [SettingsSection.Week]: pick(SettingsSection.Week),
    [SettingsSection.Manual]: pick(SettingsSection.Manual),
    [SettingsSection.Pace]: pick(SettingsSection.Pace),
    [SettingsSection.Wake]: pick(SettingsSection.Wake),
    [SettingsSection.CcaNotices]: pick(SettingsSection.CcaNotices),
    [SettingsSection.Advanced]: specs.filter((spec) => !placed.has(spec.key)),
  };
}

/** O que a pessoa digitou ou marcou: texto para números e texto, booleano para interruptores. */
export type DraftValue = string | boolean;
export type Drafts = Readonly<Record<string, DraftValue>>;

export function toDraft(spec: SettingSpec, value: SettingValue): DraftValue {
  if (spec.kind === SettingKind.Boolean) return value === true;
  return String(value);
}

export const FieldProblem = {
  Required: "required",
  NotNumber: "not-number",
  NotWhole: "not-whole",
  TooLow: "too-low",
  TooHigh: "too-high",
  NotAllowed: "not-allowed",
  /** Fora do passo do campo (as janelas da semana andam de 5 em 5 horas). */
  NotStep: "not-step",
  /** A janela de aproveitar a semana não aceita 0: para não aproveitar, desliga-se a chave. */
  ZeroWindow: "zero-window",
  TooLong: "too-long",
  /** O cca recusou o valor mesmo depois da conferência do app. */
  Refused: "refused",
} as const;
export type FieldProblem = (typeof FieldProblem)[keyof typeof FieldProblem];

export interface FieldError {
  readonly problem: FieldProblem;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export const MAX_TEXT_LENGTH = 500;

export type Parsed =
  | { readonly ok: true; readonly value: SettingValue }
  | { readonly ok: false; readonly error: FieldError };

function isMultipleOf(value: number, step: number): boolean {
  const ratio = value / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-9;
}

/** Confere o rascunho contra o schema do cca, para apontar o campo antes de pedir ao cca (AC-15). */
export function parseDraft(spec: SettingSpec, draft: DraftValue): Parsed {
  const fail = (problem: FieldProblem, extra: Partial<FieldError> = {}): Parsed => ({
    ok: false,
    error: { problem, ...extra },
  });
  switch (spec.kind) {
    case SettingKind.Boolean:
      return { ok: true, value: draft === true };
    case SettingKind.Number:
    case SettingKind.Integer: {
      const text = String(draft).trim();
      if (text === "") return fail(FieldProblem.Required);
      const value = Number(text);
      if (!Number.isFinite(value)) return fail(FieldProblem.NotNumber);
      if (spec.kind === SettingKind.Integer && !Number.isInteger(value)) return fail(FieldProblem.NotWhole);
      if (spec.step !== undefined && spec.min !== undefined) {
        if (value === 0 && spec.key === SettingKey.HarvestWeekHours) {
          return fail(FieldProblem.ZeroWindow, { min: spec.min });
        }
        if (value < spec.min) return fail(FieldProblem.TooLow, { min: spec.min });
        if (!isMultipleOf(value, spec.step)) {
          return fail(FieldProblem.NotStep, { min: spec.min, step: spec.step });
        }
      }
      if (spec.min !== undefined && value < spec.min) return fail(FieldProblem.TooLow, { min: spec.min });
      if (spec.max !== undefined && value > spec.max) return fail(FieldProblem.TooHigh, { max: spec.max });
      return { ok: true, value };
    }
    case SettingKind.Enum: {
      const text = String(draft);
      return (spec.values ?? []).includes(text) ? { ok: true, value: text } : fail(FieldProblem.NotAllowed);
    }
    case SettingKind.Text: {
      const text = String(draft);
      if (text.trim() === "") return fail(FieldProblem.Required);
      if (text.length > MAX_TEXT_LENGTH) return fail(FieldProblem.TooLong, { max: MAX_TEXT_LENGTH });
      // Caracteres de controle não passam no cca; apontar aqui evita uma ida e volta.
      // biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente o que se quer recusar
      if (/[\u0000-\u001f\u007f]/.test(text)) return fail(FieldProblem.NotAllowed);
      return { ok: true, value: text };
    }
    default:
      return fail(FieldProblem.NotAllowed);
  }
}

/** Esta mudança dá mais poder ao cca e ele vai pedir a sua confirmação? */
export function needsConfirmation(spec: SettingSpec, value: SettingValue): boolean {
  const rule = spec.confirmation;
  if (rule === "none") return false;
  if (rule === "required") return true;
  if ("requiredUnless" in rule) return !rule.requiredUnless.includes(value);
  return rule.requiredFor.includes(value);
}

/** Tipos que o app sabe editar; os outros aparecem só para leitura. */
export function isEditable(spec: SettingSpec): boolean {
  return (
    spec.kind === SettingKind.Boolean ||
    spec.kind === SettingKind.Number ||
    spec.kind === SettingKind.Integer ||
    spec.kind === SettingKind.Enum ||
    spec.kind === SettingKind.Text
  );
}

export interface PlannedChange {
  readonly spec: SettingSpec;
  readonly value: SettingValue;
}

export type Plan =
  | { readonly ok: true; readonly changes: readonly PlannedChange[] }
  | { readonly ok: false; readonly errors: Readonly<Record<string, FieldError>> };

/**
 * O que mudou entre os valores gravados e os rascunhos. Se algum valor não vale, nada é enviado e todos os
 * campos errados são apontados de uma vez. Os ajustes que pedem confirmação vão por último, para um "não"
 * da pessoa não deixar de fora os demais.
 */
export function planChanges(
  specs: readonly SettingSpec[],
  saved: Readonly<Record<string, SettingValue>>,
  drafts: Drafts,
): Plan {
  const errors: Record<string, FieldError> = {};
  const changes: PlannedChange[] = [];
  for (const spec of specs) {
    const draft = drafts[spec.key];
    if (draft === undefined || !isEditable(spec)) continue;
    const current = saved[spec.key];
    // Só o que a pessoa mexeu é conferido; um valor já gravado não vira erro de campo.
    if (current !== undefined && draft === toDraft(spec, current)) continue;
    const parsed = parseDraft(spec, draft);
    if (!parsed.ok) {
      errors[spec.key] = parsed.error;
      continue;
    }
    if (parsed.value !== saved[spec.key]) changes.push({ spec, value: parsed.value });
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const ordered = [
    ...changes.filter((change) => !needsConfirmation(change.spec, change.value)),
    ...changes.filter((change) => needsConfirmation(change.spec, change.value)),
  ];
  return { ok: true, changes: ordered };
}
