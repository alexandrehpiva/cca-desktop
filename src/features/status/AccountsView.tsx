import { CcaErrorCode } from "../../contracts/errors";
import type { StatusGateway } from "../../contracts/gateway";
import type { Locale } from "../../i18n";
import type { StartupGateway } from "../../platform/startup";
import { Banner, BannerTone, Button, ButtonVariant, Card, StateKind, StateView, Switch } from "../../ui";
import { AutoSwapPanel, type AutoSwapSources } from "../autoswap";
import { AccountCard } from "./AccountCard";
import { CapacityTable } from "./CapacityTable";
import { computeCapacity } from "./capacity";
import type { AccountsExtension, SetupReason } from "./extension";
import { fill, formatAge } from "./format";
import { countText, type StatusMessages, statusMessagesFor } from "./messages";
import { oldestAgeMinutes, readAccounts } from "./model";
import { useStartup } from "./useStartup";
import { useNow, useStatusReport } from "./useStatusReport";

/** Falhas de instalação que o assistente de primeiro uso explica, em vez da tela de erro. */
const SETUP_CODES: readonly string[] = [
  CcaErrorCode.NotInstalled,
  CcaErrorCode.Unsupported,
  CcaErrorCode.EnvironmentUnavailable,
];

export function readErrorText(code: string, messages: StatusMessages): string {
  const known = messages.errors as Readonly<Record<string, string>>;
  return known[code] ?? messages.errors["command-failed"];
}

function StartupCard({
  gateway,
  messages,
}: {
  readonly gateway: StartupGateway;
  readonly messages: StatusMessages;
}) {
  const startup = useStartup(gateway);
  return (
    <Card as="section" aria-labelledby="startup-heading">
      <div className="status-startup">
        <h2 className="status-section-title" id="startup-heading">
          {messages.startup.heading}
        </h2>
        {startup.available ? (
          <Switch
            label={messages.startup.label}
            hint={messages.startup.hint}
            checked={startup.enabled === true}
            disabled={startup.enabled === null || startup.busy}
            onChange={startup.set}
          />
        ) : (
          <p className="status-muted">{messages.startup.unavailable}</p>
        )}
        {startup.failed && <Banner tone={BannerTone.Warning}>{messages.startup.failed}</Banner>}
      </div>
    </Card>
  );
}

/** Tela Contas (#/accounts): todas as contas, qual está em uso e a medida de cada uma (AC-01 a AC-03). */
export function AccountsView({
  gateway,
  startup,
  locale,
  timeZone,
  pollMs,
  extension,
  autoSwap,
}: {
  readonly gateway: StatusGateway;
  readonly startup: StartupGateway;
  readonly locale: Locale;
  readonly timeZone?: string;
  readonly pollMs?: number;
  /** Ações sobre as contas (trocar, cadastrar, gerenciar); sem isto a tela só lê e mostra. */
  readonly extension?: AccountsExtension;
  /** De onde o painel "Troca automática" lê (AC-38); sem isto a tela não mostra o painel. */
  readonly autoSwap?: AutoSwapSources;
}) {
  const messages = statusMessagesFor(locale);
  const status = useStatusReport(gateway, pollMs === undefined ? {} : { pollMs });
  const now = useNow();

  if (status.report === null) {
    if (status.loading) {
      return <StateView kind={StateKind.Loading} title={messages.loading} />;
    }
    const code = status.error?.code ?? "command-failed";
    if (extension !== undefined && SETUP_CODES.includes(code)) {
      return (
        <extension.Frame status={status} readings={[]}>
          <extension.Setup reason={{ kind: "error", code } satisfies SetupReason} />
        </extension.Frame>
      );
    }
    return (
      <StateView
        kind={StateKind.Error}
        title={messages.errors.title}
        action={<Button onClick={status.reload}>{messages.errors.retry}</Button>}
      >
        {readErrorText(code, messages)}
      </StateView>
    );
  }

  const readings = readAccounts(status.report, now);
  const oldest = oldestAgeMinutes(readings);
  const updated =
    oldest === null
      ? messages.summary.updatedNow
      : fill(messages.summary.updated, { age: formatAge(oldest, locale) });

  if (readings.length === 0 && extension !== undefined) {
    return (
      <extension.Frame status={status} readings={readings}>
        <extension.Setup reason={{ kind: "empty" }} />
      </extension.Frame>
    );
  }

  const content = (
    <div className="status-view">
      <div className="status-toolbar">
        <p className="status-muted" aria-live="polite">
          {countText(messages, locale, readings.length)}
          {readings.length > 0 && ` · ${updated}`}
        </p>
        <div className="status-toolbar__actions">
          {extension !== undefined && <extension.Toolbar />}
          <Button
            variant={ButtonVariant.Primary}
            icon="refresh"
            loading={status.measuring}
            onClick={status.measureNow}
          >
            {status.measuring ? messages.measure.measuring : messages.measure.now}
          </Button>
        </div>
      </div>
      {extension?.Banner !== undefined && <extension.Banner readings={readings} />}
      {status.measuring && <Banner tone={BannerTone.Info}>{messages.measure.measuringHint}</Banner>}
      {status.measureError !== null && (
        <Banner
          tone={BannerTone.Warning}
          title={messages.measure.failed}
          onDismiss={status.dismissMeasureError}
          dismissLabel={messages.measure.dismiss}
        >
          {`${messages.measure.failedBody} ${readErrorText(status.measureError.code, messages)}`}
        </Banner>
      )}
      {readings.length === 0 ? (
        <StateView kind={StateKind.Empty} icon="accounts" title={messages.empty.title}>
          {messages.empty.body}
        </StateView>
      ) : (
        <ul className="status-grid" aria-label={messages.list.heading}>
          {readings.map((reading) => (
            <li key={reading.id}>
              <AccountCard
                reading={reading}
                messages={messages}
                locale={locale}
                now={now}
                timeZone={timeZone}
                actions={extension === undefined ? undefined : <extension.CardActions reading={reading} />}
              />
            </li>
          ))}
        </ul>
      )}
      {readings.length > 0 && (
        <CapacityTable capacity={computeCapacity(readings)} messages={messages} locale={locale} />
      )}
      {autoSwap !== undefined && (
        <AutoSwapPanel sources={autoSwap} readings={readings} locale={locale} timeZone={timeZone} />
      )}
      <StartupCard gateway={startup} messages={messages} />
    </div>
  );
  return extension === undefined ? (
    content
  ) : (
    <extension.Frame status={status} readings={readings}>
      {content}
    </extension.Frame>
  );
}
