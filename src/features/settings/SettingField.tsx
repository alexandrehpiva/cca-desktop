import { SettingKind, type SettingSpec, type SettingValue } from "../../contracts/ccaSettings";
import { Button, ButtonVariant, SelectField, Switch, TextField } from "../../ui";
import { fill } from "../status/format";
import type { SettingsMessages } from "./messages";
import {
  type DraftValue,
  type FieldError,
  isEditable,
  needsConfirmation,
  parseDraft,
  toDraft,
} from "./model";
import { unitOf } from "./units";

interface Labelled {
  readonly label: string;
  readonly hint: string;
}

/** Texto de produto do campo, quando o app o conhece; senão um nome genérico, sem nada do cca. */
export function describeField(spec: SettingSpec, messages: SettingsMessages): Labelled {
  const base = describeBase(spec, messages);
  const unit = unitOf(spec.key);
  return unit === undefined || spec.kind === SettingKind.Boolean
    ? base
    : { ...base, label: `${base.label} (${messages.fieldMeta.units[unit]})` };
}

/** O app tem texto de produto (nome e explicação) para este ajuste. */
export function hasProductText(spec: SettingSpec, messages: SettingsMessages): boolean {
  return (messages.fields as Readonly<Record<string, Labelled>>)[spec.key] !== undefined;
}

function describeBase(spec: SettingSpec, messages: SettingsMessages): Labelled {
  const known = (messages.fields as Readonly<Record<string, Labelled>>)[spec.key];
  const limits = {
    min: spec.min === undefined ? "" : String(spec.min),
    max: spec.max === undefined ? "" : String(spec.max),
  };
  if (known !== undefined) return { label: known.label, hint: fill(known.hint, limits) };
  return { label: messages.otherSetting, hint: "" };
}

function problemText(error: FieldError, messages: SettingsMessages): string {
  const text =
    (messages.problems as Readonly<Record<string, string>>)[error.problem] ?? messages.problems.refused;
  return fill(text, {
    min: error.min === undefined ? "" : String(error.min),
    max: error.max === undefined ? "" : String(error.max),
    step: error.step === undefined ? "" : String(error.step),
  });
}

/** O problema de um rascunho em linguagem da tela, para quem mostra o erro na hora (a janela da semana). */
export function problemMessage(error: FieldError, messages: SettingsMessages): string {
  return problemText(error, messages);
}

export function optionLabel(spec: SettingSpec, value: string, messages: SettingsMessages): string {
  const byKey = (messages.enums as Readonly<Record<string, Readonly<Record<string, string>>>>)[spec.key];
  return byKey?.[value] ?? value;
}

/** O aviso do que passa a acontecer, mostrado enquanto a mudança que pede confirmação ainda não foi salva. */
function effectText(spec: SettingSpec, value: SettingValue, messages: SettingsMessages): string | null {
  if (!needsConfirmation(spec, value)) return null;
  const effects = messages.effects as Readonly<Record<string, string>>;
  return effects[spec.key] ?? messages.effects.generic;
}

/** O padrão do ajuste como a pessoa o lê: ligado, desligado, o nome da opção ou o número com a unidade. */
export function defaultText(spec: SettingSpec, messages: SettingsMessages): string {
  if (spec.kind === SettingKind.Boolean)
    return spec.default === true ? messages.fieldMeta.on : messages.fieldMeta.off;
  if (spec.kind === SettingKind.Enum) return optionLabel(spec, String(spec.default), messages);
  const unit = unitOf(spec.key);
  return unit === undefined ? String(spec.default) : `${spec.default} ${messages.fieldMeta.units[unit]}`;
}

/** Linha do padrão com a ação de restaurá-lo; só oferece restaurar quando o valor da tela já é outro. */
export function DefaultLine({
  spec,
  draft,
  disabled,
  messages,
  onChange,
}: {
  readonly spec: SettingSpec;
  readonly draft: DraftValue;
  readonly disabled: boolean;
  readonly messages: SettingsMessages;
  readonly onChange: (value: DraftValue) => void;
}) {
  const isDefault = draft === toDraft(spec, spec.default);
  return (
    <div className="settings-meta">
      <span>{fill(messages.fieldMeta.defaultIs, { value: defaultText(spec, messages) })}</span>
      {!isDefault && (
        <Button
          size="sm"
          variant={ButtonVariant.Ghost}
          disabled={disabled}
          onClick={() => onChange(toDraft(spec, spec.default))}
        >
          {messages.fieldMeta.restore}
        </Button>
      )}
    </div>
  );
}

export function SettingField({
  spec,
  draft,
  saved,
  error,
  disabled,
  messages,
  onChange,
}: {
  readonly spec: SettingSpec;
  readonly draft: DraftValue;
  readonly saved: SettingValue | undefined;
  readonly error: FieldError | undefined;
  readonly disabled: boolean;
  readonly messages: SettingsMessages;
  readonly onChange: (value: DraftValue) => void;
}) {
  const { label, hint } = describeField(spec, messages);
  const errorMessage = error === undefined ? undefined : problemText(error, messages);

  if (!isEditable(spec)) {
    return (
      <p className="settings-readonly">
        <strong>{label}</strong> {fill(messages.readOnly, { value: String(saved ?? spec.default) })}
      </p>
    );
  }

  const parsed = parseDraft(spec, draft);
  const changed = saved !== undefined && parsed.ok && parsed.value !== saved;
  const effect = changed && parsed.ok ? effectText(spec, parsed.value, messages) : null;

  let control: React.ReactNode;
  switch (spec.kind) {
    case SettingKind.Boolean:
      control = (
        <Switch label={label} hint={hint} checked={draft === true} disabled={disabled} onChange={onChange} />
      );
      break;
    case SettingKind.Enum:
      control = (
        <SelectField
          label={label}
          hint={hint}
          error={errorMessage}
          value={String(draft)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {(spec.values ?? []).map((value) => (
            <option key={value} value={value}>
              {optionLabel(spec, value, messages)}
            </option>
          ))}
        </SelectField>
      );
      break;
    case SettingKind.Text:
      control = (
        <TextField
          label={label}
          hint={hint}
          error={errorMessage}
          value={String(draft)}
          disabled={disabled}
          maxLength={undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
    default:
      control = (
        <TextField
          label={label}
          hint={hint}
          error={errorMessage}
          value={String(draft)}
          disabled={disabled}
          inputMode="decimal"
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }

  return (
    <div className="settings-field" data-key={spec.key}>
      {control}
      {errorMessage !== undefined && spec.kind === SettingKind.Boolean && (
        <span className="ui-field__error">{errorMessage}</span>
      )}
      {effect !== null && <p className="settings-effect">{effect}</p>}
      <DefaultLine spec={spec} draft={draft} disabled={disabled} messages={messages} onChange={onChange} />
    </div>
  );
}
