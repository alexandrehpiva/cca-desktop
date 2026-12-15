import type { ReactNode } from "react";
import { AccountState } from "../../contracts/status";
import type { Locale } from "../../i18n";
import { Badge, BadgeTone, Card, Gauge, Icon } from "../../ui";
import { PriorityMark } from "../priority";
import { fill, formatAge, formatMoment } from "./format";
import type { StatusMessages } from "./messages";
import type { AccountReading, UsageWindow } from "./model";

interface Context {
  readonly messages: StatusMessages;
  readonly locale: Locale;
  readonly now: Date;
  readonly timeZone?: string | undefined;
}

export function classText(reading: AccountReading, messages: StatusMessages): string {
  return reading.accountClass === "work" ? messages.account.classWork : messages.account.classPersonal;
}

const STATE_TEXT = {
  [AccountState.Available]: "available",
  [AccountState.Blocked]: "blocked",
  [AccountState.Unmeasured]: "unmeasured",
  [AccountState.NoLogin]: "noLogin",
  [AccountState.IdentityMismatch]: "identityMismatch",
} as const;

const STATE_HELP = {
  [AccountState.Blocked]: "blocked",
  [AccountState.Unmeasured]: "unmeasured",
  [AccountState.NoLogin]: "noLogin",
  [AccountState.IdentityMismatch]: "identityMismatch",
} as const;

export function stateTone(state: AccountState): BadgeTone {
  switch (state) {
    case AccountState.Available:
      return BadgeTone.Success;
    case AccountState.Blocked:
      return BadgeTone.Danger;
    case AccountState.Unmeasured:
      return BadgeTone.Neutral;
    default:
      return BadgeTone.Warning;
  }
}

export function stateLabel(state: AccountState, messages: StatusMessages): string {
  return messages.states[STATE_TEXT[state]];
}

/** Texto de renovação: "Renova 15:00", ou "Renovou 15:00" quando a janela já virou. */
export function renewalText(window: UsageWindow, context: Context): string | undefined {
  if (window.resetsAt === null) return undefined;
  const when = formatMoment(window.resetsAt, context.now, context.locale, context.timeZone);
  return fill(window.renewed ? context.messages.account.renewed : context.messages.account.renews, { when });
}

export function ageText(reading: AccountReading, context: Context): string | undefined {
  if (reading.ageMinutes === null) return undefined;
  return fill(context.messages.account.measuredAgo, { age: formatAge(reading.ageMinutes, context.locale) });
}

export function ActiveMark({ messages }: { readonly messages: StatusMessages }) {
  return (
    <Badge tone={BadgeTone.Accent}>
      <Icon name="check" />
      {messages.account.inUse}
    </Badge>
  );
}

function Ring({
  name,
  caption,
  windowText,
  usage,
  active,
  context,
}: {
  readonly name: string;
  readonly caption: string;
  readonly windowText: string;
  readonly usage: UsageWindow | null;
  readonly active: boolean;
  readonly context: Context;
}): ReactNode {
  const renewal = usage === null ? undefined : renewalText(usage, context);
  return (
    <div className="status-ring">
      <Gauge
        size="sm"
        label={`${name}, ${windowText}`}
        percent={usage?.percent ?? null}
        unmeasuredText={context.messages.states.unmeasured}
        caption={caption}
        glow={active}
      />
      <div className="status-ring__text">
        <span className="status-ring__title">{windowText}</span>
        {renewal !== undefined && <span className="status-ring__sub">{renewal}</span>}
      </div>
    </div>
  );
}

/** Uma conta no painel completo (AC-01 e AC-02). */
export function AccountCard({
  reading,
  actions,
  ...context
}: Context & {
  readonly reading: AccountReading;
  /** Ações do pé do cartão (trocar, gerenciar), quando alguém as fornece. */
  readonly actions?: ReactNode;
}) {
  const { messages } = context;
  const hasMeasure = reading.fiveHour !== null || reading.weekly !== null;
  const age = ageText(reading, context);
  const blockedText =
    reading.state === AccountState.Blocked
      ? reading.blockedUntil === null
        ? messages.account.blockedNoTime
        : fill(messages.account.blockedUntil, {
            when: formatMoment(reading.blockedUntil, context.now, context.locale, context.timeZone),
          })
      : undefined;

  return (
    <Card as="article" aria-labelledby={`account-${reading.id}`}>
      <div className="status-card" data-active={reading.active || undefined} data-state={reading.state}>
        <div className="status-card__head">
          <h3 className="status-card__name" id={`account-${reading.id}`}>
            {reading.name}
          </h3>
          <div className="status-card__badges">
            {reading.active && <ActiveMark messages={messages} />}
            <PriorityMark reading={reading} />
            {reading.excludedFromAuto && <Badge>{messages.account.excludedFromAuto}</Badge>}
            <Badge>{classText(reading, messages)}</Badge>
            {reading.state !== AccountState.Available && (
              <Badge dot tone={stateTone(reading.state)}>
                {stateLabel(reading.state, messages)}
              </Badge>
            )}
          </div>
        </div>
        {hasMeasure && (
          <div className="status-card__rings">
            <Ring
              name={reading.name}
              caption={messages.account.fiveHoursShort}
              windowText={messages.account.fiveHours}
              usage={reading.fiveHour}
              active={reading.active}
              context={context}
            />
            <Ring
              name={reading.name}
              caption={messages.account.weekCaption}
              windowText={messages.account.week}
              usage={reading.weekly}
              active={reading.active}
              context={context}
            />
          </div>
        )}
        {blockedText !== undefined && (
          <p className="status-card__note status-card__note--bad">{blockedText}</p>
        )}
        {reading.state !== AccountState.Available && (
          <p className="status-card__note">{messages.help[STATE_HELP[reading.state]]}</p>
        )}
        {age !== undefined && (
          <p className="status-card__age">
            <Icon name="history" />
            <span>
              {age}. {messages.account.measureStale}
            </span>
          </p>
        )}
        {actions}
      </div>
    </Card>
  );
}
