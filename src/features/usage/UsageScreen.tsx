import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { UsageReport } from "../../contracts/usage";
import { type Locale, type Messages, messagesFor } from "../../i18n";
import { Banner, BannerTone, Button, Card, Segmented, StateKind, StateView, TextField } from "../../ui";
import {
  AccountFilter,
  type AccountFilterStore,
  localAccountFilterStore,
  UNASSIGNED,
  useAccountFilter,
} from "../account-filter";
import { summarize, tokensOf } from "./aggregate";
import { StackedBars } from "./Chart";
import { accountValues, filterReport } from "./filter";
import {
  daysInRange,
  fill,
  formatCompact,
  formatDate,
  formatDay,
  formatPercent,
  formatTokens,
  formatUsd,
  localDay,
  shiftDay,
} from "./format";
import { localOverrideStore, type OverrideStore } from "./overrides";
import { PriceDialog } from "./PriceDialog";
import { bundledPriceTable, daysBetween, type PriceTable, priceWarning } from "./pricing";
import { UsageTable } from "./UsageTable";
import { type UsagePort, UsageStatus, useUsage } from "./useUsage";

const Preset = { Week: "7", Month: "30", Quarter: "90", Custom: "custom" } as const;
type Preset = (typeof Preset)[keyof typeof Preset];
const MAX_RANGE_DAYS = 366;
const ACCOUNT_FILTER_KEY = "cca-desktop.usage-accounts";

const SERIES_KEYS = ["input", "output", "cacheWrite", "cacheRead"] as const;

export interface UsageScreenProps {
  readonly port: UsagePort;
  readonly locale: Locale;
  readonly table?: PriceTable;
  readonly overrideStore?: OverrideStore;
  /** Onde fica a escolha de contas; os testes passam um armazenamento próprio. */
  readonly accountFilterStore?: AccountFilterStore;
  /** Dia de hoje (`AAAA-MM-DD`); os testes fixam. */
  readonly today?: () => string;
}

function isDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

/** Tela Consumo: tokens por conta, modelo e dia, com o custo equivalente a preço de tabela da API. */
export function UsageScreen({
  port,
  locale,
  table = bundledPriceTable,
  overrideStore,
  accountFilterStore,
  today = () => localDay(new Date()),
}: UsageScreenProps) {
  const messages = messagesFor(locale);
  const text = messages.usage;
  const store = useMemo(() => overrideStore ?? localOverrideStore(), [overrideStore]);
  const [overrides, setOverrides] = useState(() => store.read());
  const [preset, setPreset] = useState<Preset>(Preset.Month);
  const [custom, setCustom] = useState(() => ({ from: shiftDay(today(), -29), to: today() }));
  const [applied, setApplied] = useState(custom);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [pricesOpen, setPricesOpen] = useState(false);

  const todayDay = today();
  const range =
    preset === Preset.Custom ? applied : { from: shiftDay(todayDay, 1 - Number(preset)), to: todayDay };
  const { state, reload } = useUsage(port, range);

  useEffect(() => {
    store.write(overrides);
  }, [store, overrides]);

  const filterStore = useMemo(
    () => accountFilterStore ?? localAccountFilterStore(ACCOUNT_FILTER_KEY),
    [accountFilterStore],
  );
  const accounts = useMemo(
    () => (state.status === UsageStatus.Ready ? accountValues(state.report) : []),
    [state],
  );
  const { selection, change: changeAccounts } = useAccountFilter(filterStore, accounts);
  const shownReport = useMemo(
    () => (state.status === UsageStatus.Ready ? filterReport(state.report, selection) : null),
    [state, selection],
  );

  const pricing = useMemo(() => ({ table, overrides }), [table, overrides]);
  const summary = useMemo(
    () => (shownReport === null ? null : summarize(shownReport, pricing)),
    [shownReport, pricing],
  );

  const usedModels = useMemo(
    () => [...new Set((summary?.byModel ?? []).map((row) => row.key ?? ""))].filter((id) => id !== ""),
    [summary],
  );

  function applyCustom() {
    if (!isDay(custom.from) || !isDay(custom.to) || custom.from > custom.to) {
      return setRangeError(text.period.invalidRange);
    }
    if (daysBetween(custom.from, custom.to) >= MAX_RANGE_DAYS) return setRangeError(text.period.tooLong);
    setRangeError(null);
    setApplied(custom);
  }

  const periodOptions = [
    { value: Preset.Week, label: text.period.last7 },
    { value: Preset.Month, label: text.period.last30 },
    { value: Preset.Quarter, label: text.period.last90 },
    { value: Preset.Custom, label: text.period.custom },
  ];

  const toolbar = (
    <div className="usage-toolbar">
      <Segmented legend={text.period.legend} options={periodOptions} value={preset} onChange={setPreset} />
      {preset === Preset.Custom && (
        <form
          className="usage-toolbar__custom"
          onSubmit={(event) => {
            event.preventDefault();
            applyCustom();
          }}
        >
          <TextField
            label={text.period.from}
            type="date"
            value={custom.from}
            onChange={(event) => setCustom({ ...custom, from: event.target.value })}
            error={rangeError ?? undefined}
          />
          <TextField
            label={text.period.to}
            type="date"
            value={custom.to}
            onChange={(event) => setCustom({ ...custom, to: event.target.value })}
          />
          <Button type="submit">{text.period.apply}</Button>
        </form>
      )}
      {accounts.length > 1 && (
        <AccountFilter
          messages={messages.accountFilter}
          options={accounts.map((value) => ({
            value,
            label: value === UNASSIGNED ? messages.accountFilter.none : value,
          }))}
          value={selection}
          onChange={changeAccounts}
        />
      )}
      <Button icon="refresh" onClick={reload} disabled={state.status === UsageStatus.Loading}>
        {text.refresh}
      </Button>
    </div>
  );

  let body: ReactNode;
  if (state.status === UsageStatus.Loading) {
    body = (
      <StateView kind={StateKind.Loading} title={text.loadingTitle} loadingLabel={messages.states.loading}>
        {text.loadingBody}
      </StateView>
    );
  } else if (state.status === UsageStatus.Upgrade) {
    body = (
      <StateView
        kind={StateKind.Empty}
        icon="info"
        title={text.upgradeTitle}
        action={<Button onClick={reload}>{text.upgradeAction}</Button>}
      >
        {text.upgradeBody}
      </StateView>
    );
  } else if (state.status === UsageStatus.Error) {
    body = (
      <StateView
        kind={StateKind.Error}
        title={text.errorTitle}
        action={<Button onClick={reload}>{text.retry}</Button>}
      >
        {text.errorBody[state.error.code]}
      </StateView>
    );
  } else if (summary !== null && tokensOf(summary.total) === 0) {
    body = (
      <StateView kind={StateKind.Empty} icon="usage" title={text.emptyTitle}>
        {text.emptyBody}
      </StateView>
    );
  } else if (summary !== null && shownReport !== null) {
    body = (
      <Report
        report={shownReport}
        summary={summary}
        messages={messages}
        locale={locale}
        table={table}
        today={todayDay}
        onAdjust={() => setPricesOpen(true)}
      />
    );
  }

  return (
    <div className="usage">
      {toolbar}
      {body}
      <PriceDialog
        key={pricesOpen ? "open" : "closed"}
        open={pricesOpen}
        onClose={() => setPricesOpen(false)}
        messages={messages}
        locale={locale}
        table={table}
        overrides={overrides}
        onChange={setOverrides}
        usedModels={usedModels}
      />
    </div>
  );
}

function Report({
  report,
  summary,
  messages,
  locale,
  table,
  today,
  onAdjust,
}: {
  readonly report: UsageReport;
  readonly summary: ReturnType<typeof summarize>;
  readonly messages: Messages;
  readonly locale: Locale;
  readonly table: PriceTable;
  readonly today: string;
  readonly onAdjust: () => void;
}) {
  const text = messages.usage;
  const { total } = summary;
  const days = daysInRange(report.from, report.to);
  const byDay = new Map(summary.byDay.map((row) => [row.key, row.totals]));
  const values = days.map((day) => {
    const totals = byDay.get(day);
    return totals === undefined
      ? [0, 0, 0, 0]
      : [
          totals.inputTokens,
          totals.outputTokens,
          totals.cacheWrite5mTokens + totals.cacheWrite1hTokens,
          totals.cacheReadTokens,
        ];
  });
  const sums = values.map((parts) => parts.reduce((a, b) => a + b, 0));
  const peakIndex = sums.indexOf(Math.max(...sums));
  const seriesLabels = {
    input: text.kinds.input,
    output: text.kinds.output,
    cacheWrite: text.kinds.cacheWrite,
    cacheRead: text.kinds.cacheRead,
  };
  const warning = priceWarning(table, today, summary.unpricedModels);
  const estimatedPercent = report.attribution.timeline.percent;
  const unknownPercent = report.attribution.unknown.percent;
  const modelName = (id: string) => table.models.find((model) => model.id === id)?.name ?? id;

  return (
    <>
      {warning !== null && (
        <Banner tone={BannerTone.Warning} title={text.stale.title}>
          {[
            warning.ageDays === null ? null : fill(text.stale.age, { days: warning.ageDays }),
            warning.missingModels.length === 0
              ? null
              : fill(text.stale.missing, { models: warning.missingModels.join(", ") }),
          ]
            .filter((part) => part !== null)
            .join(" ")}{" "}
          <Button size="sm" onClick={onAdjust}>
            {text.stale.action}
          </Button>
        </Banner>
      )}

      <div className="usage-summary">
        <Card padded>
          <p className="usage-summary__label">{text.totalTokens}</p>
          <p className="usage-summary__value">{formatCompact(tokensOf(total), locale)}</p>
          <p className="usage-summary__note">
            {fill(text.responses, { count: formatTokens(total.responses, locale) })}
            {report.coveredSince !== null &&
              ` · ${fill(text.countedSince, { date: formatDate(report.coveredSince, locale) })}`}
          </p>
        </Card>
        <Card padded>
          <p className="usage-summary__label">{text.cost.heading}</p>
          <p className="usage-summary__value">{formatUsd(total.costUsd, locale)}</p>
          <p className="usage-summary__note">
            {text.cost.subtitle} ·{" "}
            {fill(text.cost.priceTable, { date: formatDate(table.retrievedAt, locale) })}
          </p>
        </Card>
      </div>

      <Banner tone={BannerTone.Info}>
        {text.cost.subscription} {text.cost.scope}
        {total.unpricedTokens > 0 &&
          ` ${fill(text.cost.unpriced, { tokens: formatTokens(total.unpricedTokens, locale) })}`}
        {estimatedPercent > 0 &&
          ` ${fill(text.attribution.estimated, { percent: formatPercent(estimatedPercent, locale) })}`}
        {unknownPercent > 0 &&
          ` ${fill(text.attribution.unknown, { percent: formatPercent(unknownPercent, locale) })}`}
      </Banner>

      <section className="usage-chart-card" aria-labelledby="usage-chart-title">
        <h3 className="usage-table__title" id="usage-chart-title">
          {text.chart.title}
        </h3>
        <ul className="usage-legend">
          {SERIES_KEYS.map((key) => (
            <li key={key}>
              <span className={`usage-legend__swatch usage-chart__bar--${key}`} aria-hidden="true" />
              {seriesLabels[key]}
            </li>
          ))}
        </ul>
        <StackedBars
          days={days}
          series={SERIES_KEYS.map((key) => ({ key, label: seriesLabels[key] }))}
          values={values}
          locale={locale}
          description={fill(text.chart.summary, {
            from: formatDay(report.from, locale),
            to: formatDay(report.to, locale),
            total: formatCompact(tokensOf(total), locale),
            day: formatDay(days[peakIndex] ?? report.from, locale),
            peak: formatCompact(sums[peakIndex] ?? 0, locale),
          })}
        />
      </section>

      <UsageTable
        caption={text.tables.account}
        keyHeader={text.tables.accountColumn}
        rows={summary.byAccount}
        label={(row) => row.key ?? text.noAccount}
        messages={text}
        locale={locale}
        showShare
      />
      <UsageTable
        caption={text.tables.model}
        keyHeader={text.tables.modelColumn}
        rows={summary.byModel}
        label={(row) => `${modelName(row.key ?? "")}${row.fast ? ` (${text.fast})` : ""}`}
        messages={text}
        locale={locale}
      />
      <UsageTable
        caption={text.tables.day}
        keyHeader={text.tables.dayColumn}
        rows={[...summary.byDay].reverse()}
        label={(row) => formatDay(row.key ?? "", locale)}
        messages={text}
        locale={locale}
      />
      <div className="usage-footer">
        <Button size="sm" onClick={onAdjust}>
          {text.prices.adjust}
        </Button>
      </div>
    </>
  );
}
