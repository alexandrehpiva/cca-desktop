import { useId } from "react";
import type { SettingSpec } from "../../contracts/ccaSettings";
import type { Locale } from "../../i18n";
import { Button, ButtonVariant, Icon } from "../../ui";
import { fill } from "../status/format";
import type { SettingsMessages } from "./messages";
import { type DraftValue, type FieldError, parseDraft } from "./model";
import { DefaultLine, describeField, problemMessage } from "./SettingField";
import { stepWindow, WEEK_HOURS, WEEK_WINDOW_INFO_ABOVE_HOURS, weekShare } from "./weekWindow";

/**
 * Campo de uma janela da semana (horas): menos e mais andam de `step` em `step`, o valor também pode ser digitado
 * e o que não vale (0, abaixo do mínimo, fora do passo) é apontado na hora, com a mensagem simples.
 * Não há máximo: acima de 30 h a tela só informa (AC-42).
 */
export function WindowField({
  spec,
  draft,
  error,
  disabled,
  off = false,
  locale,
  messages,
  extra,
  onChange,
}: {
  readonly spec: SettingSpec;
  readonly draft: DraftValue;
  readonly error: FieldError | undefined;
  readonly disabled: boolean;
  /** A chave que a habilita está desligada: o campo fica parado, o valor guardado e o resto do texto some. */
  readonly off?: boolean;
  readonly locale: Locale;
  readonly messages: SettingsMessages;
  /** Texto abaixo do campo (o efeito, ou o aviso de que está desabilitado). */
  readonly extra?: React.ReactNode;
  readonly onChange: (value: DraftValue) => void;
}) {
  const id = useId();
  const { label, hint } = describeField(spec, messages);
  const step = spec.step ?? 5;
  const min = spec.min ?? step;
  const parsed = parseDraft(spec, draft);
  const problem = parsed.ok ? error : (error ?? parsed.error);
  const hours = parsed.ok ? Number(parsed.value) : null;
  const typed = Number(String(draft).trim());
  const base = Number.isFinite(typed) && String(draft).trim() !== "" ? typed : Number(spec.default);
  const move = (direction: 1 | -1) => onChange(String(stepWindow(base, direction, step, min)));
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    hours === null ? 0 : weekShare(hours),
  );

  return (
    <div className="settings-field settings-window" data-key={spec.key}>
      <label className="ui-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="settings-stepper">
        <Button
          size="sm"
          variant={ButtonVariant.Secondary}
          disabled={disabled || off || base <= min}
          aria-label={fill(messages.week.decrease, { step: String(step) })}
          onClick={() => move(-1)}
        >
          {`−${step}`}
        </Button>
        <input
          id={id}
          className="ui-input settings-stepper__input"
          inputMode="numeric"
          value={String(draft)}
          disabled={disabled || off}
          aria-invalid={problem !== undefined || undefined}
          aria-describedby={`${id}-hint`}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          size="sm"
          variant={ButtonVariant.Secondary}
          disabled={disabled || off}
          aria-label={fill(messages.week.increase, { step: String(step) })}
          onClick={() => move(1)}
        >
          {`+${step}`}
        </Button>
        <span className="settings-stepper__unit">{messages.fieldMeta.units.hours}</span>
      </div>
      <span className="ui-field__hint" id={`${id}-hint`}>
        {hint}
      </span>
      {off ? null : problem !== undefined ? (
        <span className="ui-field__error">
          <Icon name="alert" />
          {problemMessage(problem, messages)}
        </span>
      ) : (
        hours !== null && (
          <>
            <span className="ui-field__hint">
              {fill(messages.week.stepHint, { step: String(step), min: String(min) })}{" "}
              {hours >= WEEK_HOURS
                ? fill(messages.week.shareWhole, { hours: String(hours) })
                : fill(messages.week.shareHint, { hours: String(hours), percent })}
            </span>
            {hours > WEEK_WINDOW_INFO_ABOVE_HOURS && (
              <p className="settings-effect" role="note">
                {messages.week.infoLarge}
              </p>
            )}
          </>
        )
      )}
      {extra}
      <DefaultLine spec={spec} draft={draft} disabled={disabled} messages={messages} onChange={onChange} />
    </div>
  );
}
