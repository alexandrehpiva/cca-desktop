import { useState } from "react";
import { ScheduleTarget } from "../../contracts/ccaSettings";
import type { Locale } from "../../i18n";
import type { InsightsPort } from "../../platform/history";
import type { SettingsPort } from "../../platform/settings";
import { Badge, BadgeTone, Banner, BannerTone, Button, ButtonVariant, Card, Spinner } from "../../ui";
import { healthMessagesFor, outcomeNotice, ScheduleButton, type ScheduleOutcome } from "../health";
import { useHealth } from "../health/useHealth";
import type { SettingsMessages } from "./messages";

const TARGETS = [ScheduleTarget.Auto, ScheduleTarget.Guard, ScheduleTarget.Router] as const;
const BADGE = {
  ok: BadgeTone.Success,
  neutral: BadgeTone.Neutral,
  warning: BadgeTone.Warning,
  danger: BadgeTone.Danger,
} as const;

/** Agendamento, vigia e roteador: o estado de cada um e ligar ou remover (AC-14). Muda o computador: pede confirmação. */
export function ScheduleSection({
  insights,
  schedules,
  locale,
  messages,
}: {
  readonly insights: Pick<InsightsPort, "readHealth">;
  readonly schedules: Pick<SettingsPort, "changeSchedule">;
  readonly locale: Locale;
  readonly messages: SettingsMessages;
}) {
  const health = healthMessagesFor(locale);
  const { state, reload } = useHealth(insights);
  const [notice, setNotice] = useState<ScheduleOutcome | null>(null);
  const shown = notice === null ? null : outcomeNotice(notice, health);

  function finished(outcome: ScheduleOutcome) {
    setNotice(outcome);
    if (outcome.kind === "done") reload();
  }

  return (
    <div className="settings-schedule">
      {shown !== null && (
        <Banner
          tone={
            shown.tone === "success"
              ? BannerTone.Success
              : shown.tone === "warning"
                ? BannerTone.Warning
                : BannerTone.Danger
          }
          {...(shown.title === undefined ? {} : { title: shown.title })}
          onDismiss={() => setNotice(null)}
          dismissLabel={health.reactivate.dismiss}
        >
          {shown.text}
        </Banner>
      )}
      {state.status === "loading" && <Spinner label={messages.schedule.loading} />}
      <ul className="settings-schedule__list">
        {TARGETS.map((target) => {
          const found =
            state.status === "ready" ? state.items.find((entry) => entry.target === target) : undefined;
          return (
            <li key={target}>
              <Card>
                <div className="settings-schedule__row">
                  <div className="settings-schedule__text">
                    <h3 className="settings-schedule__name">{health.names[target]}</h3>
                    <p className="settings-muted">{health.about[target]}</p>
                  </div>
                  {found !== undefined && (
                    <Badge tone={BADGE[found.severity]} dot>
                      {health.states[found.state]}
                    </Badge>
                  )}
                  <div className="settings-schedule__actions">
                    <ScheduleButton
                      target={target}
                      install
                      label={messages.schedule.turnOn}
                      port={schedules}
                      messages={health}
                      onFinished={finished}
                    />
                    <ScheduleButton
                      target={target}
                      install={false}
                      label={messages.schedule.turnOff}
                      variant={ButtonVariant.Ghost}
                      port={schedules}
                      messages={health}
                      onFinished={finished}
                    />
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <div className="settings-actions">
        <Button variant={ButtonVariant.Ghost} size="sm" icon="refresh" onClick={reload}>
          {messages.schedule.refresh}
        </Button>
      </div>
    </div>
  );
}
