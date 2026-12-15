import { useState } from "react";
import {
  AutoAction,
  AutoNoticeCode,
  type DecisionEntry,
  type RankingEntry,
  type Rejection,
} from "../../contracts/autoSwap";
import { AccountClass } from "../../contracts/status";
import type { Locale } from "../../i18n";
import { Badge, BadgeTone, Banner, BannerTone, Button, Card, StateKind, StateView } from "../../ui";
import { fill, formatMoment } from "../status/format";
import type { AccountReading } from "../status/model";
import { useNow } from "../status/useStatusReport";
import { DEFAULT_ON_DISMISS_KEY, readDismissed, rememberDismissed } from "./dismissed";
import { type AutoSwapMessages, autoSwapMessagesFor } from "./messages";
import {
  ageText,
  durationText,
  guardText,
  lastAppliedSwap,
  modeText,
  nextCheckText,
  originText,
  priorityText,
  reasonText,
  rejectionText,
  type TimeContext,
  tierText,
} from "./model";
import { type AutoSwapData, type AutoSwapSources, useAutoSwap } from "./useAutoSwap";

/** Para onde o link "Ajustes" leva: a tela Configurações. */
const SETTINGS_HASH = "#/settings";
interface Context {
  readonly messages: AutoSwapMessages;
  readonly time: TimeContext;
  readonly nameOf: (id: string) => string;
}

function Row({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="autoswap-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function classText(messages: AutoSwapMessages, reading: AccountReading): string {
  if (reading.accountClass === AccountClass.Work) return messages.classes.work;
  if (reading.accountClass === AccountClass.Personal) return messages.classes.personal;
  return messages.classes.unknown;
}

function inUseText(ctx: Context, readings: readonly AccountReading[]): string {
  const { messages } = ctx;
  const active = readings.find((reading) => reading.active);
  if (active === undefined) return messages.inUse.none;
  const klass = classText(messages, active);
  const percent = active.fiveHour?.percent;
  if (percent === null || percent === undefined) {
    return fill(active.fiveHour === null ? messages.inUse.unmeasured : messages.inUse.plain, {
      name: active.name,
      class: klass,
    });
  }
  return fill(messages.inUse.withFiveHour, {
    name: active.name,
    class: klass,
    percent: String(Math.round(percent)),
  });
}

function decisionBlock(ctx: Context, data: AutoSwapData) {
  const { messages, nameOf, time } = ctx;
  const decision = data.simulation?.decision ?? data.auto?.lastDecision ?? null;
  if (decision === null) return <p className="status-muted">{messages.decision.none}</p>;
  const to = decision.to === null || decision.to === undefined ? null : nameOf(decision.to);
  const from = decision.from === null || decision.from === undefined ? null : nameOf(decision.from);
  const onlyNotifies = data.auto?.mode === "notify-only";
  let headline: string;
  switch (decision.action) {
    case AutoAction.Swap:
      headline =
        to === null
          ? messages.decision.swapUnnamed
          : fill(onlyNotifies ? messages.decision.notApplied : messages.decision.swap, { to });
      break;
    case AutoAction.Keep:
      headline = from === null ? messages.decision.keepUnnamed : fill(messages.decision.keep, { from });
      break;
    case AutoAction.Wait: {
      const comeback = data.simulation?.decision.comebackAt;
      const who = data.simulation?.decision.comebackAccountId;
      headline =
        comeback !== null && comeback !== undefined && who !== null && who !== undefined
          ? fill(messages.decision.waitComeback, {
              name: nameOf(who),
              when: formatMoment(new Date(comeback), time.now, time.locale, time.timeZone),
            })
          : messages.decision.wait;
      break;
    }
    default:
      headline = messages.decision.undecided;
  }
  return (
    <>
      <strong>{headline}</strong>
      <span className="autoswap-reason">{reasonText(messages, decision.reason)}</span>
    </>
  );
}

function lastSwapBlock(ctx: Context, decisions: readonly DecisionEntry[]) {
  const { messages, nameOf, time } = ctx;
  const swap = lastAppliedSwap(decisions);
  if (swap === null) return <span className="status-muted">{messages.lastSwap.none}</span>;
  const origin = originText(messages, swap.origin);
  const reason = reasonText(messages, swap.reason);
  return (
    <>
      <span>
        {fill(messages.lastSwap.line, {
          when: formatMoment(new Date(swap.at), time.now, time.locale, time.timeZone),
          from: swap.from === null || swap.from === undefined ? "–" : nameOf(swap.from),
          to: swap.to === null || swap.to === undefined ? "–" : nameOf(swap.to),
        })}
      </span>
      <span className="autoswap-reason">
        {origin === "" ? reason : fill(messages.lastSwap.reasonOrigin, { reason, origin })}
      </span>
    </>
  );
}

function rankingParts(ctx: Context, entry: RankingEntry): string[] {
  const { messages, time } = ctx;
  const parts = [fill(messages.ranking.slack, { percent: String(Math.round(entry.slackPercent)) })];
  if (entry.slackExpiresAt !== null && entry.slackExpiresAt !== undefined) {
    parts.push(
      fill(messages.ranking.slackUntil, {
        when: formatMoment(new Date(entry.slackExpiresAt), time.now, time.locale, time.timeZone),
      }),
    );
  }
  if (entry.effectivePoints !== undefined) {
    parts.push(fill(messages.ranking.points, { points: String(Math.round(entry.effectivePoints)) }));
  }
  const minutes = entry.runway?.minutes;
  if (minutes !== null && minutes !== undefined) {
    parts.push(fill(messages.ranking.runway, { time: durationText(messages, minutes * 60) }));
  }
  return parts;
}

function RankingCard({ ctx, data }: { readonly ctx: Context; readonly data: AutoSwapData }) {
  const { messages, nameOf, time } = ctx;
  const decision = data.simulation?.decision;
  if (decision === undefined) return null;
  const ranking = decision.ranking;
  const inRanking = new Set(ranking.map((entry) => entry.accountId));
  const behind = new Set(
    decision.rejected
      .filter((r) => r.reason === "lower-ranked" && inRanking.has(r.accountId))
      .map((r) => r.accountId),
  );
  const leftOut: readonly Rejection[] = decision.rejected.filter((r) => !behind.has(r.accountId));
  if (ranking.length === 0 && leftOut.length === 0) return null;
  const heading =
    decision.to === null
      ? messages.ranking.headingNeutral
      : fill(messages.ranking.heading, { name: nameOf(decision.to) });
  return (
    <aside className="autoswap-ranking" aria-labelledby="autoswap-ranking-heading">
      <h3 className="autoswap-subtitle" id="autoswap-ranking-heading">
        {heading}
      </h3>
      <ol className="autoswap-ranking__list">
        {ranking.map((entry, index) => (
          <li key={entry.accountId}>
            <span className="autoswap-ranking__name">
              {nameOf(entry.accountId)}
              <Badge tone={entry.tier === "harvest" ? BadgeTone.Success : BadgeTone.Neutral}>
                {tierText(messages, entry.tier)}
              </Badge>
            </span>
            <span className="autoswap-ranking__why">
              {[
                ...rankingParts(ctx, entry),
                ...(behind.has(entry.accountId) ? [messages.ranking.behind] : []),
              ].join(" · ")}
            </span>
            {index === 0 && <span className="sr-only">{messages.ranking.first}</span>}
          </li>
        ))}
      </ol>
      {leftOut.length > 0 && (
        <>
          <h4 className="autoswap-ranking__out">{messages.ranking.leftOut}</h4>
          <ul className="autoswap-ranking__list">
            {leftOut.map((rejection) => (
              <li key={rejection.accountId}>
                <span className="autoswap-ranking__name">{nameOf(rejection.accountId)}</span>
                <span className="autoswap-ranking__why">
                  {rejectionText(messages, rejection.reason, time)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="status-muted">{messages.ranking.footnote}</p>
    </aside>
  );
}

function historyLine(ctx: Context, entry: DecisionEntry): string {
  const { messages, nameOf } = ctx;
  const from = entry.from === null || entry.from === undefined ? null : nameOf(entry.from);
  const to = entry.to === null || entry.to === undefined ? null : nameOf(entry.to);
  let accounts: string | null = null;
  if (entry.action === AutoAction.Swap && from !== null && to !== null) {
    accounts = fill(messages.history.fromTo, { from, to });
  } else if (from !== null) {
    accounts =
      typeof entry.worstPercent === "number"
        ? fill(messages.history.onlyAccount, { name: from, percent: String(Math.round(entry.worstPercent)) })
        : fill(messages.history.onlyName, { name: from });
  }
  const reason = reasonText(messages, entry.reason);
  return accounts === null
    ? fill(messages.history.lineNoAccounts, { reason })
    : fill(messages.history.line, { accounts, reason });
}

function actionWord(messages: AutoSwapMessages, entry: DecisionEntry): string {
  if (entry.action === AutoAction.Swap) {
    return entry.applied === false ? messages.history.actions.notApplied : messages.history.actions.swap;
  }
  if (entry.action === AutoAction.Keep) return messages.history.actions.keep;
  if (entry.action === AutoAction.Wait) return messages.history.actions.wait;
  return messages.history.actions.undecided;
}

function History({
  ctx,
  decisions,
}: {
  readonly ctx: Context;
  readonly decisions: readonly DecisionEntry[];
}) {
  const { messages, time } = ctx;
  return (
    <details className="autoswap-history">
      <summary className="autoswap-subtitle">{messages.history.heading}</summary>
      {decisions.length === 0 ? (
        <p className="status-muted">{messages.history.empty}</p>
      ) : (
        <ol className="autoswap-history__list">
          {decisions.map((entry) => (
            <li key={`${entry.at}-${entry.reason}-${entry.action}`}>
              <time dateTime={entry.at}>
                {formatMoment(new Date(entry.at), time.now, time.locale, time.timeZone)}
              </time>
              <span className="autoswap-history__action">{actionWord(messages, entry)}</span>
              <span>{historyLine(ctx, entry)}</span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

function Notices({ ctx, data }: { readonly ctx: Context; readonly data: AutoSwapData }) {
  const { messages } = ctx;
  const notices = data.auto?.notices ?? [];
  const [, setTick] = useState(0);
  return (
    <>
      {notices.map((notice) => {
        const key = `${notice.code}.${notice.at}`;
        if (notice.code === AutoNoticeCode.WeekWindowMigrated) {
          if (readDismissed(key)) return null;
          return (
            <Banner
              key={key}
              tone={BannerTone.Info}
              dismissLabel={messages.notices.dismiss}
              onDismiss={() => {
                rememberDismissed(key);
                setTick((value) => value + 1);
              }}
            >
              {messages.notices.migrated}
            </Banner>
          );
        }
        if (notice.code === AutoNoticeCode.WeekWindowInvalid) {
          return (
            <Banner key={key} tone={BannerTone.Warning}>
              {messages.notices.invalid}
            </Banner>
          );
        }
        if (notice.code === AutoNoticeCode.AutoDefaultOn) {
          if (readDismissed(DEFAULT_ON_DISMISS_KEY)) return null;
          return (
            <Banner
              key={notice.code}
              tone={BannerTone.Info}
              dismissLabel={messages.notices.dismiss}
              onDismiss={() => {
                rememberDismissed(DEFAULT_ON_DISMISS_KEY);
                setTick((value) => value + 1);
              }}
            >
              {messages.notices.defaultOnPanel}
            </Banner>
          );
        }
        // Um aviso que este app não conhece não aparece com o código cru.
        return null;
      })}
    </>
  );
}

function weekText(messages: AutoSwapMessages, data: AutoSwapData): string | null {
  const week = data.auto?.weekExpiry;
  if (week === undefined) return null;
  if (!week.enabled) return messages.week.off;
  const window =
    week.harvestWeekHours === week.nearResetWeekHours
      ? fill(messages.week.window, { hours: String(week.harvestWeekHours) })
      : fill(messages.week.windows, {
          harvest: String(week.harvestWeekHours),
          near: String(week.nearResetWeekHours),
        });
  return fill(messages.week.on, { window });
}

/**
 * Painel "Troca automática" no alto da tela Contas (AC-38, AC-39): liga ou desliga, modo, decisão de agora com o
 * motivo em linguagem simples, última troca, próxima avaliação, medição, vigia, prioridade, semana que expira,
 * o ranking das contas e o histórico de decisões. Sem número onde não há medida.
 */
export function AutoSwapPanel({
  sources,
  readings,
  locale,
  timeZone,
  pollMs,
}: {
  readonly sources: AutoSwapSources;
  readonly readings: readonly AccountReading[];
  readonly locale: Locale;
  readonly timeZone?: string | undefined;
  readonly pollMs?: number;
}) {
  const messages = autoSwapMessagesFor(locale);
  const { state, reload } = useAutoSwap(sources, pollMs === undefined ? {} : { pollMs });
  const now = useNow(1000);

  if (state.kind === "loading") {
    return (
      <Card as="section" aria-labelledby="autoswap-heading">
        <h2 className="sr-only" id="autoswap-heading">
          {messages.title}
        </h2>
        <StateView kind={StateKind.Loading} title={messages.loading} />
      </Card>
    );
  }
  if (state.kind === "outdated") {
    return (
      <Banner tone={BannerTone.Info} title={messages.outdated.title}>
        {messages.outdated.body}
      </Banner>
    );
  }
  if (state.kind === "error") {
    return (
      <Card as="section" aria-labelledby="autoswap-heading">
        <h2 className="sr-only" id="autoswap-heading">
          {messages.title}
        </h2>
        <StateView
          kind={StateKind.Error}
          title={messages.error.title}
          action={<Button onClick={reload}>{messages.error.retry}</Button>}
        >
          {messages.error.body}
        </StateView>
      </Card>
    );
  }

  const { data } = state;
  const time: TimeContext = { locale, now, timeZone };
  const nameOf = (id: string) => readings.find((reading) => reading.id === id)?.name ?? id;
  const ctx: Context = { messages, time, nameOf };
  const week = weekText(messages, data);
  const missing =
    data.simulation?.measurements.filter((m) => m.measuredAt === null).map((m) => nameOf(m.accountId)) ?? [];
  const measured = ageText(messages, data.auto?.lastMeasuredAt ?? null, now);
  const enabled = data.enabled;

  return (
    <Card as="section" aria-labelledby="autoswap-heading">
      <div className="autoswap">
        <header className="autoswap-head">
          <h2 className="status-section-title" id="autoswap-heading">
            {messages.title}
          </h2>
          <Badge tone={enabled === true ? BadgeTone.Success : BadgeTone.Neutral} dot>
            {enabled === null ? messages.unknownState : enabled ? messages.on : messages.off}
          </Badge>
          <span className="autoswap-mode">
            {messages.modeLabel}: {modeText(messages, data.auto?.mode)}
          </span>
          <a className="autoswap-link" href={SETTINGS_HASH}>
            {messages.settingsLink}
          </a>
        </header>
        {state.stale && (
          <Banner tone={BannerTone.Warning} title={messages.error.title}>
            {messages.error.body}
          </Banner>
        )}
        <Notices ctx={ctx} data={data} />
        <div className="autoswap-body">
          <dl className="autoswap-rows">
            <Row label={messages.rows.inUse}>{inUseText(ctx, readings)}</Row>
            <Row label={messages.rows.decision}>{decisionBlock(ctx, data)}</Row>
            <Row label={messages.rows.lastSwap}>{lastSwapBlock(ctx, data.decisions)}</Row>
            <Row label={messages.rows.nextCheck}>
              {nextCheckText(messages, data.auto?.nextCheckAt ?? null, now)}
              {data.auto?.silent === true ? (
                <span className="autoswap-reason">{messages.nextCheck.silent}</span>
              ) : (
                data.auto?.nextCheckAt != null && (
                  <span className="autoswap-reason">{messages.nextCheck.pace}</span>
                )
              )}
            </Row>
            <Row label={messages.rows.lastMeasured}>
              {measured ?? messages.lastMeasured.none}
              {missing.length > 0 && (
                <span className="autoswap-reason">
                  {fill(messages.lastMeasured.missing, { names: missing.join(", ") })}
                </span>
              )}
            </Row>
            <Row label={messages.rows.guard}>{guardText(messages, data.guard)}</Row>
            {data.auto?.priority !== undefined && (
              <Row label={messages.rows.priority}>
                {priorityText(messages, data.auto.priority, nameOf, time)}
              </Row>
            )}
            {week !== null && <Row label={messages.rows.week}>{week}</Row>}
          </dl>
          <RankingCard ctx={ctx} data={data} />
        </div>
        <History ctx={ctx} decisions={data.decisions} />
      </div>
    </Card>
  );
}
