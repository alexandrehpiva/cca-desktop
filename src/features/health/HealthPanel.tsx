import { useState } from "react";
import type { Locale } from "../../i18n";
import type { InsightsPort } from "../../platform/history";
import type { SettingsPort } from "../../platform/settings";
import { Badge, BadgeTone, Banner, BannerTone, Button, Card, Spinner, StateKind, StateView } from "../../ui";
import { fill, formatAge } from "../status/format";
import { errorText, type HealthMessages, healthMessagesFor } from "./messages";
import { type HealthItem, needsAttention } from "./model";
import { outcomeNotice, ScheduleButton, type ScheduleOutcome } from "./ScheduleButton";
import { useHealth } from "./useHealth";

const BADGE_TONE: Readonly<Record<HealthItem["severity"], BadgeTone>> = {
  ok: BadgeTone.Success,
  neutral: BadgeTone.Neutral,
  warning: BadgeTone.Warning,
  danger: BadgeTone.Danger,
};

function ageText(item: HealthItem, now: Date, locale: Locale): string {
  if (item.at === null) return "";
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(item.at).getTime()) / 60_000));
  return formatAge(minutes, locale);
}

function HealthCard({
  item,
  messages,
  now,
  locale,
  schedules,
  onFinished,
}: {
  readonly item: HealthItem;
  readonly messages: HealthMessages;
  readonly now: Date;
  readonly locale: Locale;
  readonly schedules: Pick<SettingsPort, "changeSchedule">;
  readonly onFinished: (outcome: ScheduleOutcome) => void;
}) {
  const reason = messages.reasons[item.reason];
  const why = fill(reason.why, {
    age: ageText(item, now, locale),
    version: item.claudeVersion ?? "",
  });
  const reactivates = item.reactivates;
  return (
    <Card as="li" aria-labelledby={`health-${item.target}`}>
      <div className="health-card">
        <div className="health-card__head">
          <h3 className="health-card__name" id={`health-${item.target}`}>
            {messages.names[item.target]}
          </h3>
          <Badge tone={BADGE_TONE[item.severity]} dot>
            {messages.states[item.state]}
          </Badge>
        </div>
        <p className="health-card__about">{messages.about[item.target]}</p>
        <p className="health-card__why">{why}</p>
        {reason.todo !== null && <p className="health-card__todo">{reason.todo}</p>}
        {reactivates !== null && (
          <div className="health-card__actions">
            <ScheduleButton
              target={reactivates}
              install
              label={messages.reactivate[reactivates]}
              variant="primary"
              port={schedules}
              messages={messages}
              onFinished={onFinished}
            />
          </div>
        )}
      </div>
    </Card>
  );
}

/** Resumo do agendamento, do vigia e do roteador: funcionando, parado ou pausado, por quê e o que fazer (AC-16). */
export function HealthPanel({
  insights,
  schedules,
  locale,
  now,
}: {
  readonly insights: Pick<InsightsPort, "readHealth">;
  readonly schedules: Pick<SettingsPort, "changeSchedule">;
  readonly locale: Locale;
  readonly now?: () => Date;
}) {
  const messages = healthMessagesFor(locale);
  const { state, reload } = useHealth(insights, now);
  const [notice, setNotice] = useState<ScheduleOutcome | null>(null);

  function finished(outcome: ScheduleOutcome) {
    setNotice(outcome);
    if (outcome.kind === "done") reload();
  }

  const shown = notice === null ? null : outcomeNotice(notice, messages);
  return (
    <section className="health" aria-labelledby="health-heading">
      <div className="health__head">
        <h2 className="health__title" id="health-heading">
          {messages.heading}
        </h2>
        {state.status === "ready" && (
          <Badge tone={needsAttention(state.items) ? BadgeTone.Warning : BadgeTone.Success} dot>
            {needsAttention(state.items) ? messages.needsAttention : messages.allGood}
          </Badge>
        )}
        <Button variant="ghost" size="sm" icon="refresh" onClick={reload}>
          {messages.refresh}
        </Button>
      </div>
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
          dismissLabel={messages.reactivate.dismiss}
        >
          {shown.text}
        </Banner>
      )}
      {state.status === "loading" && (
        <div className="health__loading" aria-busy="true">
          <Spinner label={messages.loading} />
        </div>
      )}
      {state.status === "error" && (
        <StateView
          kind={StateKind.Error}
          title={messages.heading}
          action={<Button onClick={reload}>{messages.refresh}</Button>}
        >
          {errorText(messages, state.error.ccaCode ?? state.error.code)}
        </StateView>
      )}
      {state.status === "ready" && (
        <ul className="health__list">
          {state.items.map((item) => (
            <HealthCard
              key={item.target}
              item={item}
              messages={messages}
              now={state.readAt}
              locale={locale}
              schedules={schedules}
              onFinished={finished}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
