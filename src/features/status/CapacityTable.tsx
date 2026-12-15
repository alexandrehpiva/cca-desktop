import type { AccountState } from "../../contracts/status";
import type { Locale } from "../../i18n";
import { Badge, BadgeTone, Card } from "../../ui";
import { toneForPercent } from "../../ui/tone";
import { stateLabel, stateTone } from "./AccountCard";
import { CapacityKind, type CapacityRow, type CapacityTotal } from "./capacity";
import { countedText, type StatusMessages } from "./messages";

/** Percentual com no máximo uma casa, na língua da pessoa ("83,5%" ou "83.5%"). */
export function formatPercent(value: number, locale: Locale): string {
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return `${text}%`;
}

/** Sem número: o traço é só visual; o leitor de tela ouve o texto. */
function Dash({ text }: { readonly text: string }) {
  return (
    <span className="capacity-empty">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

function Percent({
  value,
  locale,
  empty,
}: {
  readonly value: number | null;
  readonly locale: Locale;
  readonly empty: string;
}) {
  return value === null ? <Dash text={empty} /> : <>{formatPercent(value, locale)}</>;
}

function SpareCell({
  row,
  messages,
  locale,
}: {
  readonly row: CapacityRow;
  readonly messages: StatusMessages;
  readonly locale: Locale;
}) {
  const text = messages.capacity;
  if (row.spare === null) {
    const state: AccountState = row.state;
    return (
      <Badge dot tone={stateTone(state)}>
        {stateLabel(state, messages)}
      </Badge>
    );
  }
  return (
    <span className="capacity-spare" data-tone={toneForPercent(100 - row.spare)}>
      <strong>{formatPercent(row.spare, locale)}</strong>
      <span className="capacity-bar" aria-hidden="true">
        <span style={{ width: `${row.spare}%` }} />
      </span>
      {row.kind === CapacityKind.Exhausted && <Badge tone={BadgeTone.Danger}>{text.exhausted}</Badge>}
    </span>
  );
}

/** Tabela do uso total das contas (sobra por conta e total). Sem medida, o estado no lugar do número. */
export function CapacityTable({
  capacity,
  messages,
  locale,
}: {
  readonly capacity: CapacityTotal;
  readonly messages: StatusMessages;
  readonly locale: Locale;
}) {
  const text = messages.capacity;
  const cols = text.columns;
  return (
    <Card as="section" aria-labelledby="capacity-heading">
      <div className="capacity">
        <h2 className="status-section-title" id="capacity-heading">
          {text.heading}
        </h2>
        <p className="status-muted">{text.intro}</p>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a região rola na horizontal e o teclado precisa alcançá-la */}
        <section className="capacity-scroll" aria-label={text.heading} tabIndex={0}>
          <table className="capacity-table">
            <thead>
              <tr>
                <th scope="col">{cols.account}</th>
                <th scope="col" className="num">
                  {cols.fiveHoursUsed}
                </th>
                <th scope="col" className="num">
                  {cols.weekUsed}
                </th>
                <th scope="col" className="num">
                  {cols.fiveHoursFree}
                </th>
                <th scope="col" className="num">
                  {cols.weekFree}
                </th>
                <th scope="col" className="num">
                  {cols.spare}
                </th>
              </tr>
            </thead>
            <tbody>
              {capacity.rows.map((row) => (
                <tr key={row.id} data-active={row.active || undefined}>
                  <th scope="row">
                    {row.name}
                    {row.active && <span className="sr-only"> ({messages.account.inUse})</span>}
                  </th>
                  <td className="num">
                    <Percent value={row.fiveHourUsed} locale={locale} empty={text.noNumber} />
                  </td>
                  <td className="num">
                    <Percent value={row.weeklyUsed} locale={locale} empty={text.noNumber} />
                  </td>
                  <td className="num">
                    <Percent value={row.fiveHourFree} locale={locale} empty={text.noNumber} />
                  </td>
                  <td className="num">
                    <Percent value={row.weeklyFree} locale={locale} empty={text.noNumber} />
                  </td>
                  <td className="num">
                    <SpareCell row={row} messages={messages} locale={locale} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={5}>
                  {text.total}
                </th>
                <td className="num capacity-total">
                  {capacity.total === null ? (
                    <Dash text={text.noNumber} />
                  ) : (
                    <strong>{formatPercent(capacity.total, locale)}</strong>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
        <p className="status-muted" aria-live="polite">
          {capacity.counted === 0
            ? text.noneCounted
            : countedText(messages, locale, capacity.counted, capacity.accounts)}
        </p>
        <p className="status-muted">{text.howTo}</p>
        {capacity.estimated && <p className="status-muted">{text.estimated}</p>}
      </div>
    </Card>
  );
}
