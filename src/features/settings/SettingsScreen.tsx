import type { SettingSpec } from "../../contracts/ccaSettings";
import { NOTIFY_CONFIG_FEATURE } from "../../contracts/ccaSettings";
import type { ConfirmationPort } from "../../contracts/confirmation";
import type { AutoSwapPort, StatusGateway } from "../../contracts/gateway";
import { AUTO_EXPLAIN_FEATURE } from "../../contracts/health";
import type { Locale } from "../../i18n";
import type { InsightsPort } from "../../platform/history";
import type { NotificationsPort } from "../../platform/notifications";
import type { SettingsPort } from "../../platform/settings";
import { Banner, BannerTone, Button, ButtonVariant, Card, StateKind, StateView } from "../../ui";
import { fill } from "../status/format";
import { AutoSwapSettings } from "./AutoSwapSettings";
import { type SettingsMessages, settingsMessagesFor } from "./messages";
import { SettingsSection } from "./model";
import { NoticesSection } from "./NoticesSection";
import { NotifySettings } from "./NotifySettings";
import { PolicySection } from "./PolicySection";
import { ScheduleSection } from "./ScheduleSection";
import { Section } from "./Section";
import { describeField, hasProductText, SettingField } from "./SettingField";
import { useSettings } from "./useSettings";

function errorBody(messages: SettingsMessages, code: string): string {
  const known = messages.errorBody as Readonly<Record<string, string>>;
  return known[code] ?? messages.errorBody["command-failed"];
}

export interface SettingsScreenProps {
  readonly settings: SettingsPort;
  readonly insights: Pick<InsightsPort, "readHealth">;
  readonly notifications: NotificationsPort;
  readonly locale: Locale;
  /** Quem mostra a confirmação por botão: a janela da área de contas (`WithConfirmation`). */
  readonly confirmation: ConfirmationPort;
  /** Leitura da simulação, para "Ver o efeito com estes valores". Ausente: o botão não aparece. */
  readonly autoSwap?: Pick<AutoSwapPort, "readSimulation"> & Partial<Pick<AutoSwapPort, "readStatus">>;
  /** Dá os nomes das contas à política de pastas. Ausente: uma conta específica aparece como "uma conta". */
  readonly status?: StatusGateway;
}

/** Configurações (#/settings): troca automática, sessões paradas, serviços, política de pastas e avisos (AC-14, 15, 17). */
export function SettingsScreen({
  settings,
  insights,
  notifications,
  locale,
  confirmation,
  autoSwap,
  status,
}: SettingsScreenProps) {
  const messages = settingsMessagesFor(locale);
  const { load, grouped, drafts, errors, dirty, saving, outcome, edit, editMany, discard, save, reload } =
    useSettings(settings);

  const specs: readonly SettingSpec[] = load.status === "ready" ? load.specs : [];
  const names = (keys: readonly string[]) =>
    keys
      .map(
        (key) => describeField(specs.find((spec) => spec.key === key) ?? fallbackSpec(key), messages).label,
      )
      .join(", ");

  // Um ajuste que o app não sabe explicar não aparece: a descrição do cca é técnica e em inglês.
  const advanced =
    grouped === null
      ? []
      : grouped[SettingsSection.Advanced].filter((spec) => hasProductText(spec, messages));
  const fields = (list: readonly SettingSpec[]) =>
    load.status === "ready" &&
    list.map((spec) => {
      const draft = drafts[spec.key];
      return draft === undefined ? null : (
        <SettingField
          key={spec.key}
          spec={spec}
          draft={draft}
          saved={load.saved[spec.key]}
          error={errors[spec.key]}
          disabled={saving}
          messages={messages}
          onChange={(value) => edit(spec.key, value)}
        />
      );
    });

  return (
    <div className="settings">
      {load.status === "loading" && <StateView kind={StateKind.Loading} title={messages.loadingTitle} />}

      {load.status === "error" && (
        <StateView
          kind={StateKind.Error}
          title={messages.errorTitle}
          action={<Button onClick={reload}>{messages.retry}</Button>}
        >
          {errorBody(messages, load.error.ccaCode ?? load.error.code)}
        </StateView>
      )}

      {load.status === "upgrade" && (
        <StateView
          kind={StateKind.Empty}
          icon="settings"
          title={messages.upgrade.title}
          action={<Button onClick={reload}>{messages.upgrade.action}</Button>}
        >
          {messages.upgrade.body}
        </StateView>
      )}

      {load.status === "ready" && grouped !== null && (
        <>
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save(confirmation);
            }}
            noValidate
          >
            <AutoSwapSettings
              specs={specs}
              grouped={grouped}
              saved={load.saved}
              drafts={drafts}
              errors={errors}
              features={load.features}
              disabled={saving}
              locale={locale}
              messages={messages}
              autoSwap={autoSwap}
              hasExplain={load.features.includes(AUTO_EXPLAIN_FEATURE)}
              edit={edit}
              editMany={editMany}
            />
            <Section title={messages.sections.wake.title} intro={messages.sections.wake.intro}>
              <Card>
                <div className="settings-fields">{fields(grouped[SettingsSection.Wake])}</div>
              </Card>
            </Section>
            {load.features.includes(NOTIFY_CONFIG_FEATURE) ? (
              <NotifySettings
                specs={specs}
                saved={load.saved}
                drafts={drafts}
                errors={errors}
                disabled={saving}
                messages={messages}
                port={settings}
                confirmation={confirmation}
                edit={edit}
              />
            ) : (
              <Section title={messages.sections.ccaNotices.title} intro={messages.sections.ccaNotices.intro}>
                <Card>
                  <div className="settings-fields">{fields(grouped[SettingsSection.CcaNotices])}</div>
                  <p className="settings-muted">{messages.notify.needsUpdate}</p>
                </Card>
              </Section>
            )}
            {advanced.length > 0 && (
              <section className="settings-section">
                <details className="settings-advanced">
                  <summary>{messages.sections.advanced.title}</summary>
                  <p className="settings-muted">{messages.sections.advanced.intro}</p>
                  <Card>
                    <div className="settings-fields">{fields(advanced)}</div>
                  </Card>
                </details>
              </section>
            )}

            <div className="settings-savebar">
              {outcome?.kind === "saved" && <Banner tone={BannerTone.Success}>{messages.save.saved}</Banner>}
              {outcome?.kind === "invalid" && (
                <Banner tone={BannerTone.Warning}>{messages.save.fixFields}</Banner>
              )}
              {outcome?.kind === "partial" && (
                <Banner tone={BannerTone.Warning} title={messages.save.partialTitle}>
                  {[
                    outcome.notConfirmed.length > 0 &&
                      fill(messages.save.notConfirmed, { names: names(outcome.notConfirmed) }),
                    outcome.refused.length > 0 &&
                      fill(messages.save.refused, { names: names(outcome.refused) }),
                    outcome.failed.length > 0 && fill(messages.save.failed, { names: names(outcome.failed) }),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </Banner>
              )}
              <div className="settings-savebar__row">
                <span className="settings-muted" aria-live="polite">
                  {dirty ? messages.save.unsaved : ""}
                </span>
                <Button variant={ButtonVariant.Ghost} disabled={!dirty || saving} onClick={discard}>
                  {messages.save.discard}
                </Button>
                <Button type="submit" variant={ButtonVariant.Primary} disabled={!dirty} loading={saving}>
                  {saving ? messages.save.saving : messages.save.save}
                </Button>
              </div>
            </div>
          </form>

          <Section title={messages.sections.schedule.title} intro={messages.sections.schedule.intro}>
            <ScheduleSection insights={insights} schedules={settings} locale={locale} messages={messages} />
          </Section>
          <Section title={messages.sections.policy.title} intro={messages.sections.policy.intro}>
            <PolicySection port={settings} status={status} messages={messages} />
          </Section>
        </>
      )}

      <Section title={messages.sections.appNotices.title} intro={messages.sections.appNotices.intro}>
        <NoticesSection port={notifications} messages={messages} />
      </Section>
    </div>
  );
}

/** Um nome para uma chave que já não está no schema lido (não deveria acontecer; evita quebrar a mensagem). */
function fallbackSpec(key: string): SettingSpec {
  return { key, group: "", kind: "text", description: key, default: "", confirmation: "none" };
}
