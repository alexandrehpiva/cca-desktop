import { type ReactNode, useState } from "react";
import {
  AUTO_DEFAULT_ON_FEATURE,
  SettingKey,
  type SettingSpec,
  type SettingValue,
} from "../../contracts/ccaSettings";
import type { AutoSwapPort } from "../../contracts/gateway";
import type { Locale } from "../../i18n";
import { Card, Segmented, Switch, TextField } from "../../ui";
import { DefaultOnNotice } from "../autoswap";
import { fill } from "../status/format";
import type { SettingsMessages } from "./messages";
import { type Drafts, type DraftValue, type FieldError, SettingsSection } from "./model";
import { AutoModeId, availableModes, detectMode, modeDrafts } from "./modes";
import { Section } from "./Section";
import { DefaultLine, problemMessage, SettingField } from "./SettingField";
import { SimulationPreview } from "./SimulationPreview";
import { WindowField } from "./WindowField";

const MANUAL_DEFAULT_MINUTES = 30;
const KEY_THRESHOLD = "thresholdPercent";
const KEY_INTERVAL = "minMinutesBetweenSwaps";
const KEY_NEAR_FIVE = "nearResetFiveHourMinutes";
const KEY_NEAR_CEILING = "nearResetCeilingPercent";

export interface AutoSwapSettingsProps {
  readonly specs: readonly SettingSpec[];
  readonly grouped: Readonly<Record<SettingsSection, SettingSpec[]>>;
  readonly saved: Readonly<Record<string, SettingValue>>;
  readonly drafts: Drafts;
  readonly errors: Readonly<Record<string, FieldError>>;
  readonly features: readonly string[];
  readonly disabled: boolean;
  readonly locale: Locale;
  readonly messages: SettingsMessages;
  /** Sem a porta, ou sem a função `auto-explain` no cca, o botão "Ver o efeito" não aparece. */
  readonly autoSwap:
    | (Pick<AutoSwapPort, "readSimulation"> & Partial<Pick<AutoSwapPort, "readStatus">>)
    | undefined;
  readonly hasExplain: boolean;
  readonly edit: (key: string, value: DraftValue) => void;
  readonly editMany: (patch: Readonly<Record<string, DraftValue>>) => void;
}

type FieldProps = { readonly spec: SettingSpec } & AutoSwapSettingsProps;

function Field({ spec, ...props }: FieldProps) {
  const draft = props.drafts[spec.key];
  if (draft === undefined) return null;
  return (
    <SettingField
      spec={spec}
      draft={draft}
      saved={props.saved[spec.key]}
      error={props.errors[spec.key]}
      disabled={props.disabled}
      messages={props.messages}
      onChange={(value) => props.edit(spec.key, value)}
    />
  );
}

/** A troca automática das Configurações, agrupada por pergunta (AC-41 a AC-46, AC-52). */
export function AutoSwapSettings(props: AutoSwapSettingsProps) {
  const { grouped, messages } = props;
  const titles = messages.autoSections;
  const asked = (section: SettingsSection, title: { title: string; intro: string }) => {
    const list = grouped[section];
    if (list.length === 0) return null;
    return (
      <Section title={title.title} intro={title.intro}>
        <Card>
          <div className="settings-fields">
            {list.map((spec) => (
              <Field key={spec.key} spec={spec} {...props} />
            ))}
          </div>
        </Card>
      </Section>
    );
  };
  return (
    <>
      <Section title={messages.sections.auto.title} intro={messages.sections.auto.intro}>
        <Card>
          <div className="settings-fields">
            {props.features.includes(AUTO_DEFAULT_ON_FEATURE) && (
              <DefaultOnNotice
                port={props.autoSwap?.readStatus ? { readStatus: props.autoSwap.readStatus } : undefined}
                locale={props.locale}
              />
            )}
            {grouped[SettingsSection.Auto].map((spec) => (
              <Field key={spec.key} spec={spec} {...props} />
            ))}
          </div>
        </Card>
      </Section>
      <ModeSection {...props} />
      {asked(SettingsSection.Leave, titles.leave)}
      {asked(SettingsSection.Destination, titles.destination)}
      {grouped[SettingsSection.Week].length > 0 && (
        <Section title={titles.week.title} intro={titles.week.intro}>
          <WeekSection {...props} />
        </Section>
      )}
      {grouped[SettingsSection.Manual].length > 0 && (
        <Section title={titles.manual.title} intro={titles.manual.intro}>
          <Card>
            <div className="settings-fields">
              {grouped[SettingsSection.Manual].map((spec) => (
                <ManualChoice key={spec.key} spec={spec} {...props} />
              ))}
            </div>
          </Card>
        </Section>
      )}
      {asked(SettingsSection.Pace, titles.pace)}
      {props.autoSwap !== undefined && props.hasExplain && (
        <SimulationPreview
          port={props.autoSwap}
          specs={props.specs}
          saved={props.saved}
          drafts={props.drafts}
          messages={messages}
        />
      )}
    </>
  );
}

function ModeSection(props: AutoSwapSettingsProps) {
  const { specs, drafts, features, messages, grouped } = props;
  const offered = availableModes(specs, features);
  const current = detectMode(specs, drafts, offered);
  const labels = messages.mode.labels;
  const options = [
    ...offered.map((mode) => ({ value: mode as AutoModeId, label: labels[mode] })),
    ...(current === AutoModeId.Custom ? [{ value: AutoModeId.Custom, label: labels.custom }] : []),
  ];
  const balanceFields = grouped[SettingsSection.Mode].filter((spec) => spec.key.startsWith("balance."));
  const showBalance = drafts[SettingKey.AutoMode] === "balance" && balanceFields.length > 0;
  const help = messages.mode.help as Readonly<Record<string, string>>;
  const shown = (key: string) =>
    numberShown(drafts[key], props.saved[key] ?? specs.find((spec) => spec.key === key)?.default);
  const helpText = fill(help[current] ?? "", {
    threshold: shown(KEY_THRESHOLD),
    interval: shown(KEY_INTERVAL),
  });
  return (
    <Section title={messages.autoSections.mode.title} intro={messages.autoSections.mode.intro}>
      <Card>
        <div className="settings-fields">
          <Segmented<AutoModeId>
            legend={messages.mode.legend}
            options={options}
            value={current}
            onChange={(mode) => {
              if (mode === AutoModeId.Custom) return;
              props.editMany(modeDrafts(mode, specs));
            }}
          />
          <p className="settings-muted" data-testid="mode-help">
            {helpText}
          </p>
          <p className="settings-muted">{messages.mode.chosenNote}</p>
          {showBalance && (
            <div className="settings-balance" data-testid="balance-card">
              <h3 className="settings-policy__title">{messages.balance.title}</h3>
              <p className="settings-muted">{messages.balance.intro}</p>
              <div className="settings-balance__fields">
                {balanceFields.map((spec) => (
                  <Field key={spec.key} spec={spec} {...props} />
                ))}
              </div>
              <p className="settings-effect" role="note">
                {messages.balance.weekNote}
              </p>
            </div>
          )}
        </div>
      </Card>
    </Section>
  );
}

/** O número que a pessoa vê agora no campo; se o texto não é número, o valor gravado ou o padrão. */
function numberShown(draft: DraftValue | undefined, fallback: SettingValue | undefined): string {
  const text = draft === undefined ? "" : String(draft).trim();
  return text !== "" && Number.isFinite(Number(text)) ? text : String(fallback ?? "");
}

/** A semana que está para expirar (Figura 10): a chave, a janela, a queima e o "perto da renovação". */
function WeekSection(props: AutoSwapSettingsProps) {
  const { grouped, drafts, saved, specs, messages, locale } = props;
  const week = grouped[SettingsSection.Week];
  const switchSpec = week.find((spec) => spec.key === SettingKey.WeekExpiryEnabled);
  const harvest = week.find((spec) => spec.key === SettingKey.HarvestWeekHours);
  const near = week.find((spec) => spec.key === SettingKey.NearResetWeekHours);
  const others = week.filter(
    (spec) =>
      spec.key !== SettingKey.WeekExpiryEnabled &&
      spec.key !== SettingKey.HarvestWeekHours &&
      spec.key !== SettingKey.NearResetWeekHours,
  );
  // Sem a chave no schema (cca antigo), a janela vale sempre.
  const on = switchSpec === undefined ? true : drafts[SettingKey.WeekExpiryEnabled] === true;
  const shownValue = (key: string) =>
    numberShown(drafts[key], saved[key] ?? specs.find((spec) => spec.key === key)?.default);
  const hours = shownValue(SettingKey.HarvestWeekHours);

  const renderWindow = (spec: SettingSpec, off: boolean, extra?: ReactNode) => {
    const draft = drafts[spec.key];
    if (draft === undefined) return null;
    if (spec.step === undefined) return <Field key={spec.key} spec={spec} {...props} />;
    return (
      <WindowField
        key={spec.key}
        spec={spec}
        draft={draft}
        error={props.errors[spec.key]}
        disabled={props.disabled}
        off={off}
        locale={locale}
        messages={messages}
        extra={extra}
        onChange={(value) => props.edit(spec.key, value)}
      />
    );
  };

  return (
    <Card>
      <div className="settings-fields">
        {switchSpec !== undefined && <Field spec={switchSpec} {...props} />}
        {harvest !== undefined &&
          renderWindow(
            harvest,
            !on,
            <>
              {!on && (
                <p className="settings-muted" data-testid="week-disabled">
                  {fill(messages.week.disabledKept, { hours })}
                </p>
              )}
              {switchSpec !== undefined && (
                <p className="settings-effect" data-testid="week-effect">
                  {on
                    ? fill(messages.week.effectOn, { hours })
                    : fill(messages.week.effectOff, { threshold: shownValue(KEY_THRESHOLD) })}
                </p>
              )}
            </>,
          )}
        {others.map((spec) => (
          <Field key={spec.key} spec={spec} {...props} />
        ))}
        {near !== undefined && (
          <div className="settings-near" data-testid="week-near">
            <h3 className="settings-policy__title">{messages.week.nearTitle}</h3>
            {specs.some((spec) => spec.key === KEY_NEAR_FIVE) && (
              <p className="settings-muted">
                {fill(messages.week.nearFiveHour, {
                  minutes: shownValue(KEY_NEAR_FIVE),
                  ceiling: shownValue(KEY_NEAR_CEILING),
                })}
              </p>
            )}
            {renderWindow(near, false)}
          </div>
        )}
      </div>
    </Card>
  );
}

/** "Respeitar minha troca manual": a chave e os minutos são um só ajuste (0 = desligado; ao ligar, 30). */
function ManualChoice({ spec, ...props }: FieldProps) {
  const { messages } = props;
  const draft = props.drafts[spec.key];
  const [remembered, setRemembered] = useState(MANUAL_DEFAULT_MINUTES);
  if (draft === undefined) return null;
  const minutes = Number(String(draft).trim());
  const on = !(Number.isFinite(minutes) && minutes === 0);
  const error = props.errors[spec.key];
  return (
    <div className="settings-field" data-key={spec.key}>
      <Switch
        label={messages.manual.switchLabel}
        hint={messages.manual.switchHint}
        checked={on}
        disabled={props.disabled}
        onChange={(checked) => {
          if (checked) return props.edit(spec.key, String(remembered));
          if (on) setRemembered(minutes);
          props.edit(spec.key, "0");
        }}
      />
      {on ? (
        <TextField
          label={`${messages.manual.minutesLabel} (${messages.fieldMeta.units.minutes})`}
          hint={messages.manual.minutesHint}
          error={error === undefined ? undefined : problemMessage(error, messages)}
          value={String(draft)}
          inputMode="numeric"
          disabled={props.disabled}
          onChange={(event) => props.edit(spec.key, event.target.value)}
        />
      ) : (
        <p className="settings-muted">{messages.manual.offNote}</p>
      )}
      <DefaultLine
        spec={spec}
        draft={draft}
        disabled={props.disabled}
        messages={messages}
        onChange={(value) => props.edit(spec.key, value)}
      />
    </div>
  );
}
