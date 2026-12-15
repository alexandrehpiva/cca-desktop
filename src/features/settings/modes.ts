/**
 * Modos da troca automática. Um modo é um conjunto de ajustes que o app grava com `settings set`; o `Balancear`
 * e o `Só avisar` são ligados por ajustes próprios (`autoMode`, `notifyOnly`). Escolher um modo nunca mexe na
 * chave da semana que expira nem nas janelas da semana (W11).
 */
import { SettingKey, type SettingSpec, type SettingValue } from "../../contracts/ccaSettings";
import { AUTO_MODES_FEATURE } from "../../contracts/health";
import { type Drafts, type DraftValue, parseDraft, toDraft } from "./model";

export const AutoModeId = {
  Default: "default",
  Max: "max",
  Cautious: "cautious",
  Balance: "balance",
  NotifyOnly: "notify-only",
  Custom: "custom",
} as const;
export type AutoModeId = (typeof AutoModeId)[keyof typeof AutoModeId];

const KEY_THRESHOLD = "thresholdPercent";
const KEY_CEILING = "ceilingPercent";
const KEY_HORIZON = "projectionHorizonMinutes";
const BALANCE_VALUE = "balance";

/** Ajustes que definem o modo. Os demais (inclusive a semana que expira) nunca entram na conta do modo. */
export const MODE_KEYS: readonly string[] = [
  SettingKey.AutoMode,
  SettingKey.NotifyOnly,
  KEY_THRESHOLD,
  KEY_CEILING,
  KEY_HORIZON,
];

/** Os três campos do Balancear: ao escolher o modo, voltam aos valores de partida do schema. */
export const BALANCE_KEYS: readonly string[] = [
  SettingKey.BalanceSpreadPoints,
  SettingKey.BalanceFloorPercent,
  SettingKey.BalanceWeekWeight,
];

/** O que cada modo muda em relação ao padrão (valores calibrados no plano; ver docs). */
const OVERRIDES: Readonly<Record<Exclude<AutoModeId, "custom">, Readonly<Record<string, SettingValue>>>> = {
  [AutoModeId.Default]: {},
  [AutoModeId.Max]: { [KEY_THRESHOLD]: 90, [KEY_CEILING]: 98 },
  [AutoModeId.Cautious]: { [KEY_THRESHOLD]: 70, [KEY_HORIZON]: 15 },
  [AutoModeId.Balance]: { [SettingKey.AutoMode]: BALANCE_VALUE },
  [AutoModeId.NotifyOnly]: { [SettingKey.NotifyOnly]: true },
};

const ORDER: readonly Exclude<AutoModeId, "custom">[] = [
  AutoModeId.Default,
  AutoModeId.Max,
  AutoModeId.Cautious,
  AutoModeId.Balance,
  AutoModeId.NotifyOnly,
];

const hasKey = (specs: readonly SettingSpec[], key: string) => specs.some((spec) => spec.key === key);

/** Valores de todos os ajustes de modo que o cca lista, para o modo pedido. */
function vectorOf(
  mode: Exclude<AutoModeId, "custom">,
  specs: readonly SettingSpec[],
): Map<string, SettingValue> {
  const vector = new Map<string, SettingValue>();
  for (const spec of specs) {
    if (!MODE_KEYS.includes(spec.key)) continue;
    vector.set(spec.key, OVERRIDES[mode][spec.key] ?? spec.default);
  }
  return vector;
}

/**
 * Os modos que a tela oferece. Sem a função `auto-modes` (ou sem o ajuste no schema), `Balancear` e `Só avisar`
 * ficam de fora; os modos que só trocam valores continuam.
 */
export function availableModes(
  specs: readonly SettingSpec[],
  features: readonly string[],
): readonly Exclude<AutoModeId, "custom">[] {
  const modes = features.includes(AUTO_MODES_FEATURE);
  return ORDER.filter((mode) => {
    if (mode === AutoModeId.Balance) return modes && hasKey(specs, SettingKey.AutoMode);
    if (mode === AutoModeId.NotifyOnly) return modes && hasKey(specs, SettingKey.NotifyOnly);
    return true;
  });
}

/** Qual modo os valores do formulário formam; `Custom` quando não batem com nenhum. */
export function detectMode(
  specs: readonly SettingSpec[],
  drafts: Drafts,
  offered: readonly AutoModeId[],
): AutoModeId {
  const current = new Map<string, SettingValue>();
  for (const spec of specs) {
    if (!MODE_KEYS.includes(spec.key)) continue;
    const draft = drafts[spec.key];
    if (draft === undefined) return AutoModeId.Custom;
    const parsed = parseDraft(spec, draft);
    if (!parsed.ok) return AutoModeId.Custom;
    current.set(spec.key, parsed.value);
  }
  const match = ORDER.find((mode) => {
    if (!offered.includes(mode)) return false;
    const vector = vectorOf(mode, specs);
    return [...vector].every(([key, value]) => current.get(key) === value);
  });
  return match ?? AutoModeId.Custom;
}

/** Os rascunhos que escolher o modo preenche: os ajustes do modo e, no Balancear, os três campos dele. */
export function modeDrafts(
  mode: Exclude<AutoModeId, "custom">,
  specs: readonly SettingSpec[],
): Record<string, DraftValue> {
  const patch: Record<string, DraftValue> = {};
  const byKey = new Map(specs.map((spec) => [spec.key, spec]));
  for (const [key, value] of vectorOf(mode, specs)) {
    const spec = byKey.get(key);
    if (spec !== undefined) patch[key] = toDraft(spec, value);
  }
  if (mode === AutoModeId.Balance) {
    for (const key of BALANCE_KEYS) {
      const spec = byKey.get(key);
      if (spec !== undefined) patch[key] = toDraft(spec, spec.default);
    }
  }
  return patch;
}
