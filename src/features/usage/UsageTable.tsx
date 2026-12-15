import type { ReactNode } from "react";
import type { Locale, Messages } from "../../i18n";
import { Badge, BadgeTone } from "../../ui";
import { type Row, tokensOf } from "./aggregate";
import { formatTokens, formatUsd } from "./format";

/** Custo de uma linha: o que tem preço, e à parte o que não tem. Nada é repartido por palpite. */
export function CostCell({
  row,
  messages,
  locale,
}: {
  readonly row: Row;
  readonly messages: Messages["usage"];
  readonly locale: Locale;
}) {
  const { costUsd, unpricedTokens } = row.totals;
  const everything = tokensOf(row.totals);
  if (everything > 0 && unpricedTokens === everything)
    return <Badge tone={BadgeTone.Warning}>{messages.cost.noPrice}</Badge>;
  return (
    <>
      {formatUsd(costUsd, locale)}
      {unpricedTokens > 0 && (
        <>
          {" + "}
          <Badge tone={BadgeTone.Warning}>{messages.cost.noPrice}</Badge>
        </>
      )}
    </>
  );
}

/**
 * Tabela de tokens por tipo e custo. É a leitura exata dos números e a alternativa em texto para o gráfico.
 * `label` dá o texto da primeira coluna; `share` põe uma barra de proporção decorativa.
 */
export function UsageTable({
  caption,
  keyHeader,
  rows,
  label,
  messages,
  locale,
  showShare = false,
}: {
  readonly caption: string;
  readonly keyHeader: string;
  readonly rows: readonly Row[];
  readonly label: (row: Row) => ReactNode;
  readonly messages: Messages["usage"];
  readonly locale: Locale;
  readonly showShare?: boolean;
}) {
  const grand = rows.reduce((sum, row) => sum + tokensOf(row.totals), 0);
  const kinds = messages.kinds;
  return (
    <div className="usage-table">
      <h3 className="usage-table__title">{caption}</h3>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a região rola na horizontal e o teclado precisa alcançá-la */}
      <section className="usage-table__scroll" aria-label={caption} tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">{keyHeader}</th>
              <th scope="col" className="num">
                {kinds.input}
              </th>
              <th scope="col" className="num">
                {kinds.output}
              </th>
              <th scope="col" className="num">
                {kinds.cacheWrite5m}
              </th>
              <th scope="col" className="num">
                {kinds.cacheWrite1h}
              </th>
              <th scope="col" className="num">
                {kinds.cacheRead}
              </th>
              <th scope="col" className="num">
                {kinds.total}
              </th>
              <th scope="col" className="num">
                {messages.cost.column}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const total = tokensOf(row.totals);
              return (
                <tr key={JSON.stringify([row.key, row.fast])}>
                  <th scope="row">
                    {label(row)}
                    {showShare && grand > 0 && (
                      <span className="usage-table__share" aria-hidden="true">
                        <span style={{ width: `${(total / grand) * 100}%` }} />
                      </span>
                    )}
                  </th>
                  <td className="num">{formatTokens(row.totals.inputTokens, locale)}</td>
                  <td className="num">{formatTokens(row.totals.outputTokens, locale)}</td>
                  <td className="num">{formatTokens(row.totals.cacheWrite5mTokens, locale)}</td>
                  <td className="num">{formatTokens(row.totals.cacheWrite1hTokens, locale)}</td>
                  <td className="num">{formatTokens(row.totals.cacheReadTokens, locale)}</td>
                  <td className="num">{formatTokens(total, locale)}</td>
                  <td className="num">
                    <CostCell row={row} messages={messages} locale={locale} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
