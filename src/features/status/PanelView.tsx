import { useState } from "react";
import type { StatusGateway } from "../../contracts/gateway";
import { AccountState } from "../../contracts/status";
import type { Locale } from "../../i18n";
import type { PanelGateway } from "../../platform/panel";
import {
  Badge,
  Banner,
  BannerTone,
  Button,
  ButtonVariant,
  IconButton,
  Meter,
  Spinner,
  StateKind,
  StateView,
} from "../../ui";
import { toneForPercent } from "../../ui/tone";
import { AutoSwapLine, type AutoSwapSources, useAutoSwapLine } from "../autoswap";
import { PriorityPanelLine, PriorityRowMark } from "../priority";
import { ActiveMark, ageText, classText, renewalText, stateLabel, stateTone } from "./AccountCard";
import { readErrorText } from "./AccountsView";
import type { AccountsExtension } from "./extension";
import { countText, statusMessagesFor } from "./messages";
import type { AccountReading, UsageWindow } from "./model";
import { readAccounts } from "./model";
import { usePanelFit } from "./panelFit";
import { useNow, useStatusReport } from "./useStatusReport";

function percentText(window: UsageWindow | null): string {
  return window?.percent == null ? "–" : `${Math.round(window.percent)}%`;
}

function Mini({ label, usage }: { readonly label: string; readonly usage: UsageWindow | null }) {
  const percent = usage?.percent ?? null;
  return (
    <span className="panel-mini" data-tone={percent === null ? undefined : toneForPercent(percent)}>
      <span className="panel-mini__label">{label}</span>
      <span className="panel-mini__value">{percentText(usage)}</span>
    </span>
  );
}

/** Painel compacto que abre ao clicar no ícone da barra ou da bandeja (AC-04). */
export function PanelView({
  gateway,
  panel,
  locale,
  timeZone,
  pollMs,
  extension,
  autoSwap,
}: {
  readonly gateway: StatusGateway;
  readonly panel: PanelGateway;
  readonly locale: Locale;
  readonly timeZone?: string;
  readonly pollMs?: number;
  /** As ações de trocar de conta; sem ela o painel só mostra. */
  readonly extension?: Pick<AccountsExtension, "Frame" | "RowAction">;
  /** De onde a linha "Troca automática" lê (AC-51); lida uma vez a cada atualização do painel. */
  readonly autoSwap?: Pick<AutoSwapSources, "port" | "readEnabled">;
}) {
  const messages = statusMessagesFor(locale);
  const status = useStatusReport(gateway, pollMs === undefined ? {} : { pollMs });
  const now = useNow();
  const [openFailed, setOpenFailed] = useState(false);
  const fit = usePanelFit(panel);
  const autoSwapLine = useAutoSwapLine(autoSwap, status.readAt);

  const openFull = async () => setOpenFailed(!(await panel.openMainWindow()));
  const context = { messages, locale, now, timeZone };

  let body: React.ReactNode;
  if (status.report === null) {
    body = status.loading ? (
      <StateView kind={StateKind.Loading} title={messages.loading} />
    ) : (
      <StateView
        kind={StateKind.Error}
        title={messages.errors.title}
        action={<Button onClick={status.reload}>{messages.errors.retry}</Button>}
      >
        {readErrorText(status.error?.code ?? "command-failed", messages)}
      </StateView>
    );
  } else {
    const readings = readAccounts(status.report, now);
    const active: AccountReading | undefined = readings.find((reading) => reading.active);
    const content = (
      <>
        <section className="panel-active" aria-label={messages.account.inUseMark}>
          {active === undefined ? (
            <p className="status-muted">{messages.list.none}</p>
          ) : (
            <>
              <div className="panel-active__head">
                <strong className="panel-active__name">{active.name}</strong>
                <ActiveMark messages={messages} />
                <Badge>{classText(active, messages)}</Badge>
              </div>
              {active.fiveHour !== null || active.weekly !== null ? (
                <div className="panel-active__meters">
                  <Meter
                    label={messages.account.fiveHours}
                    percent={active.fiveHour?.percent ?? null}
                    unmeasuredText={messages.states.unmeasured}
                    {...optional(
                      active.fiveHour === null ? undefined : renewalText(active.fiveHour, context),
                    )}
                  />
                  <Meter
                    label={messages.account.week}
                    percent={active.weekly?.percent ?? null}
                    unmeasuredText={messages.states.unmeasured}
                    {...optional(active.weekly === null ? undefined : renewalText(active.weekly, context))}
                  />
                </div>
              ) : (
                <p className="status-muted">{stateLabel(active.state, messages)}</p>
              )}
              {ageText(active, context) !== undefined && (
                <p className="status-card__age">{ageText(active, context)}</p>
              )}
            </>
          )}
        </section>
        <AutoSwapLine line={autoSwapLine} locale={locale} now={now} />
        <PriorityPanelLine readings={readings} />
        {readings.length === 0 ? (
          <p className="status-muted">{messages.empty.title}</p>
        ) : (
          <section aria-label={messages.panel.others}>
            <h2 className="status-section-title">
              {messages.panel.others}{" "}
              <span className="status-muted">({countText(messages, locale, readings.length)})</span>
            </h2>
            <ul className="panel-list" data-actions={extension === undefined ? undefined : ""}>
              {readings.map((reading) => (
                <li key={reading.id} className="panel-row" data-active={reading.active || undefined}>
                  <span className="panel-row__name" title={reading.name}>
                    {reading.name}
                    {reading.active && <span className="sr-only"> ({messages.account.inUse})</span>}
                  </span>
                  {reading.fiveHour === null && reading.weekly === null ? (
                    <Badge dot tone={stateTone(reading.state)}>
                      {stateLabel(reading.state, messages)}
                    </Badge>
                  ) : (
                    <span className="panel-row__usage">
                      <Mini label={messages.account.fiveHoursShort} usage={reading.fiveHour} />
                      <Mini label={messages.panel.weekShort} usage={reading.weekly} />
                      {reading.state === AccountState.Blocked && (
                        <Badge dot tone={stateTone(reading.state)}>
                          {stateLabel(reading.state, messages)}
                        </Badge>
                      )}
                    </span>
                  )}
                  {extension !== undefined && (
                    <span className="panel-row__action">
                      <extension.RowAction reading={reading} />
                    </span>
                  )}
                  <PriorityRowMark reading={reading} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
    body =
      extension === undefined ? (
        content
      ) : (
        <extension.Frame status={status} readings={readings}>
          {content}
        </extension.Frame>
      );
  }

  return (
    <div className="panel" ref={fit.frame}>
      <header className="panel__head" ref={fit.head}>
        <h1 className="panel__title">{messages.panel.title}</h1>
        {status.measuring && <Spinner label={messages.measure.measuring} />}
        <IconButton
          icon="refresh"
          label={status.measuring ? messages.measure.measuring : messages.measure.now}
          disabled={status.measuring}
          onClick={status.measureNow}
          size="sm"
        />
      </header>
      <div className="panel__body" ref={fit.body}>
        <div className="panel__content" ref={fit.content}>
          {status.measureError !== null && (
            <Banner
              tone={BannerTone.Warning}
              onDismiss={status.dismissMeasureError}
              dismissLabel={messages.measure.dismiss}
            >
              {messages.measure.failed}
            </Banner>
          )}
          {body}
        </div>
      </div>
      <footer className="panel__foot" ref={fit.foot}>
        {openFailed && <Banner tone={BannerTone.Warning}>{messages.panel.openFailed}</Banner>}
        <Button variant={ButtonVariant.Primary} onClick={openFull}>
          {messages.panel.openFull}
        </Button>
      </footer>
    </div>
  );
}

/** `exactOptionalPropertyTypes`: só passa `detail` quando há texto. */
function optional(detail: string | undefined): { detail?: string } {
  return detail === undefined ? {} : { detail };
}
