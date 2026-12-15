import { useMemo, useState } from "react";
import { isKnownReason } from "../../contracts/autoSwap";
import type { StatusGateway } from "../../contracts/gateway";
import type { SwapRecord } from "../../contracts/swapLog";
import { type Locale, messagesFor } from "../../i18n";
import type { InsightsPort } from "../../platform/history";
import type { SettingsPort } from "../../platform/settings";
import {
  Badge,
  BadgeTone,
  Button,
  ButtonVariant,
  Card,
  Segmented,
  SelectField,
  StateKind,
  StateView,
} from "../../ui";
import {
  AccountFilter,
  type AccountFilterStore,
  localAccountFilterStore,
  UNASSIGNED,
  useAccountFilter,
} from "../account-filter";
import { autoSwapMessagesFor } from "../autoswap/messages";
import { reasonText } from "../autoswap/model";
import { HealthPanel } from "../health";
import { fill } from "../status/format";
import { type HistoryMessages, historyMessagesFor } from "./messages";
import {
  applyFilter,
  Happened,
  type HistoryFilter,
  NO_FILTER,
  Period,
  paginate,
  Requester,
  recordAccountValues,
  requesterOf,
  severityOf,
} from "./model";
import { useHistory } from "./useHistory";

const ACCOUNT_FILTER_KEY = "cca-desktop.history-accounts";

const TONE = {
  ok: BadgeTone.Success,
  neutral: BadgeTone.Neutral,
  warning: BadgeTone.Warning,
  danger: BadgeTone.Danger,
} as const;

function errorBody(messages: HistoryMessages, code: string): string {
  const known = messages.errorBody as Readonly<Record<string, string>>;
  return known[code] ?? messages.errorBody["command-failed"];
}

function formatWhen(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

function outcomeText(messages: HistoryMessages, record: SwapRecord): string {
  const known = messages.outcomes as Readonly<Record<string, string>>;
  return known[record.outcome] ?? messages.outcomes.unknown;
}

/**
 * Por que a troca aconteceu (AC-40): o motivo da decisão, em linguagem simples, quando o diário traz o código;
 * sem código (registro antigo, troca à mão), quem pediu. Um código que o app não conhece cai em quem pediu e,
 * sem isso, no texto genérico do motivo: o código cru nunca aparece.
 */
export function becauseText(messages: HistoryMessages, record: SwapRecord, locale: Locale): string {
  const known = messages.because as Readonly<Record<string, string>>;
  const byOrigin = known[record.origin ?? "unknown"];
  const code = record.reasonCode;
  if (code === null || code === undefined) return byOrigin ?? messages.because.unknown;
  if (isKnownReason(code)) return reasonText(autoSwapMessagesFor(locale), code);
  return record.origin === undefined
    ? reasonText(autoSwapMessagesFor(locale), code)
    : (byOrigin ?? messages.because.unknown);
}

function Row({
  record,
  labels,
  messages,
  locale,
}: {
  readonly record: SwapRecord;
  readonly labels: Readonly<Record<string, string>>;
  readonly messages: HistoryMessages;
  readonly locale: Locale;
}) {
  const name = (id: string | null) => (id === null ? messages.noAccount : (labels[id] ?? id));
  const who = messages.requesters[requesterOf(record)];
  return (
    <tr>
      <td data-label={messages.columns.when}>
        <time dateTime={record.startedAt}>{formatWhen(record.startedAt, locale)}</time>
      </td>
      <td data-label={messages.columns.accounts}>
        {fill(messages.fromTo, { from: name(record.from), to: name(record.to) })}
      </td>
      <td data-label={messages.columns.why}>{becauseText(messages, record, locale)}</td>
      <td data-label={messages.columns.who}>{who}</td>
      <td data-label={messages.columns.result}>
        <Badge tone={TONE[severityOf(record)]} dot>
          {outcomeText(messages, record)}
        </Badge>
      </td>
    </tr>
  );
}

/** Histórico (#/history): trocas, recusas e desfeitas do diário do cca, e a saúde dos serviços (AC-16). */
export function HistoryScreen({
  insights,
  status,
  schedules,
  locale,
  accountFilterStore,
  now = () => new Date(),
}: {
  readonly insights: InsightsPort;
  readonly status: StatusGateway;
  readonly schedules: Pick<SettingsPort, "changeSchedule">;
  readonly locale: Locale;
  /** Onde fica a escolha de contas; os testes passam um armazenamento próprio. */
  readonly accountFilterStore?: AccountFilterStore;
  readonly now?: () => Date;
}) {
  const messages = historyMessagesFor(locale);
  const filterText = messagesFor(locale).accountFilter;
  const { state, reload } = useHistory(insights, status);
  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER);
  const [page, setPage] = useState(1);

  const filterStore = useMemo(
    () => accountFilterStore ?? localAccountFilterStore(ACCOUNT_FILTER_KEY),
    [accountFilterStore],
  );
  const accounts = useMemo(
    () => (state.status === "ready" ? recordAccountValues(state.records) : []),
    [state],
  );
  const { selection, change: changeAccounts } = useAccountFilter(filterStore, accounts);
  const filtered = useMemo(
    () =>
      state.status === "ready" ? applyFilter(state.records, { ...filter, accounts: selection }, now()) : [],
    [state, filter, selection, now],
  );
  const shown = paginate(filtered, page);

  function change(next: Partial<HistoryFilter>) {
    setFilter((current) => ({ ...current, ...next }));
    setPage(1);
  }

  const periodOptions = [Period.Week, Period.Month, Period.All].map((value) => ({
    value,
    label: messages.filters.periods[value],
  }));
  const filtering =
    filter.happened !== null ||
    filter.requester !== null ||
    filter.period !== NO_FILTER.period ||
    selection.length > 0;

  return (
    <div className="history">
      <HealthPanel insights={insights} schedules={schedules} locale={locale} now={now} />
      <section className="history-activity" aria-labelledby="history-heading">
        <div className="history-activity__head">
          <h2 className="history-activity__title" id="history-heading">
            {messages.heading}
          </h2>
          <Button variant={ButtonVariant.Ghost} size="sm" icon="refresh" onClick={reload}>
            {messages.refresh}
          </Button>
        </div>

        {state.status === "loading" && <StateView kind={StateKind.Loading} title={messages.loadingTitle} />}
        {state.status === "error" && (
          <StateView
            kind={StateKind.Error}
            title={messages.errorTitle}
            action={<Button onClick={reload}>{messages.retry}</Button>}
          >
            {errorBody(messages, state.error.ccaCode ?? state.error.code)}
          </StateView>
        )}
        {state.status === "ready" && state.records.length === 0 && (
          <StateView kind={StateKind.Empty} icon="history" title={messages.emptyTitle}>
            {messages.emptyBody}
          </StateView>
        )}
        {state.status === "ready" && state.records.length > 0 && (
          <>
            <fieldset className="history-filters">
              <legend className="sr-only">{messages.filters.legend}</legend>
              <Segmented
                legend={messages.filters.period}
                options={periodOptions}
                value={filter.period}
                onChange={(period) => change({ period })}
              />
              <SelectField
                label={messages.filters.happened}
                value={filter.happened ?? ""}
                onChange={(event) =>
                  change({ happened: event.target.value === "" ? null : (event.target.value as Happened) })
                }
              >
                <option value="">{messages.filters.happenedAll}</option>
                {[Happened.Done, Happened.Undone, Happened.NotDone].map((value) => (
                  <option key={value} value={value}>
                    {messages.filters.happenedOptions[value]}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label={messages.filters.requester}
                value={filter.requester ?? ""}
                onChange={(event) =>
                  change({ requester: event.target.value === "" ? null : (event.target.value as Requester) })
                }
              >
                <option value="">{messages.filters.requesterAll}</option>
                {Object.values(Requester).map((value) => (
                  <option key={value} value={value}>
                    {messages.requesters[value]}
                  </option>
                ))}
              </SelectField>
              {accounts.length > 1 && (
                <AccountFilter
                  messages={filterText}
                  options={accounts.map((value) => ({
                    value,
                    label: value === UNASSIGNED ? filterText.none : (state.labels[value] ?? value),
                  }))}
                  value={selection}
                  onChange={(next) => {
                    changeAccounts(next);
                    setPage(1);
                  }}
                />
              )}
              {filtering && (
                <Button
                  variant={ButtonVariant.Ghost}
                  size="sm"
                  onClick={() => {
                    setFilter(NO_FILTER);
                    changeAccounts([]);
                    setPage(1);
                  }}
                >
                  {messages.filters.clear}
                </Button>
              )}
            </fieldset>

            {filtered.length === 0 ? (
              <StateView kind={StateKind.Empty} icon="history" title={messages.emptyFilteredTitle}>
                {messages.emptyFilteredBody}
              </StateView>
            ) : (
              <Card padded={false}>
                <table className="history-table">
                  <thead>
                    <tr>
                      <th scope="col">{messages.columns.when}</th>
                      <th scope="col">{messages.columns.accounts}</th>
                      <th scope="col">{messages.columns.why}</th>
                      <th scope="col">{messages.columns.who}</th>
                      <th scope="col">{messages.columns.result}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.items.map((record) => (
                      <Row
                        key={record.id}
                        record={record}
                        labels={state.labels}
                        messages={messages}
                        locale={locale}
                      />
                    ))}
                  </tbody>
                </table>
                <nav className="history-pages" aria-label={messages.page.label}>
                  <span className="history-pages__range">
                    {fill(messages.page.range, {
                      first: String(shown.first),
                      last: String(shown.last),
                      total: String(shown.total),
                    })}
                  </span>
                  <Button
                    variant={ButtonVariant.Ghost}
                    size="sm"
                    disabled={shown.page <= 1}
                    onClick={() => setPage(shown.page - 1)}
                  >
                    {messages.page.previous}
                  </Button>
                  <span aria-current="page">
                    {fill(messages.page.current, { page: String(shown.page), pages: String(shown.pages) })}
                  </span>
                  <Button
                    variant={ButtonVariant.Ghost}
                    size="sm"
                    disabled={shown.page >= shown.pages}
                    onClick={() => setPage(shown.page + 1)}
                  >
                    {messages.page.next}
                  </Button>
                </nav>
              </Card>
            )}
          </>
        )}
      </section>
    </div>
  );
}
