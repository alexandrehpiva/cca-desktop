import { type FormEvent, type Ref, useEffect, useMemo, useRef, useState } from "react";
import { Locale, type Messages } from "../../i18n";
import { Badge, BadgeTone, Button, ButtonVariant, Dialog, Icon, TextField } from "../../ui";
import { fill } from "./format";
import { buildPriceRows, matchesFilter, type PriceRowData, PriceSource, parsePrice } from "./priceList";
import { normalizeModelId, type PriceOverrides, type PriceTable, UnpricedKind } from "./pricing";

/** A partir daqui a lista ganha o campo de busca. */
const SEARCH_FROM = 6;

type Text = Messages["usage"]["prices"];

function draftOf(value: number | null, locale: Locale): string {
  if (value === null) return "";
  const text = String(value);
  return locale === Locale.PtBr ? text.replace(".", ",") : text;
}

function formatPrice(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
  }).format(value);
}

/**
 * Preços de todos os modelos conhecidos numa caixa só: tabela, modelos vistos no consumo e preços da pessoa.
 * Cada linha edita o preço do modelo; o que a pessoa muda vale só neste computador e não mexe na tabela do app.
 */
export function PriceDialog({
  open,
  onClose,
  messages,
  locale,
  table,
  overrides,
  onChange,
  usedModels,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly messages: Messages;
  readonly locale: Locale;
  readonly table: PriceTable;
  readonly overrides: PriceOverrides;
  readonly onChange: (overrides: PriceOverrides) => void;
  readonly usedModels: readonly string[];
}) {
  const text = messages.usage.prices;
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const rows = useMemo(() => buildPriceRows(table, overrides, usedModels), [table, overrides, usedModels]);
  const visible = rows.filter((row) => matchesFilter(row, query));

  function setPrice(row: PriceRowData, input: number, output: number) {
    // O mesmo preço da tabela não precisa de uma sobreposição: o modelo volta a valer o da tabela.
    if (row.table !== null && row.table.input === input && row.table.output === output) {
      const { [row.id]: _dropped, ...rest } = overrides;
      onChange(rest);
    } else {
      onChange({ ...overrides, [row.id]: { inputPerMTok: input, outputPerMTok: output } });
    }
    setAnnouncement(fill(text.saved, { model: row.name }));
  }

  function clear(row: PriceRowData) {
    const { [row.id]: _dropped, ...rest } = overrides;
    onChange(rest);
    setAnnouncement(fill(row.table === null ? text.removed : text.reverted, { model: row.name }));
  }

  return (
    <Dialog
      open={open}
      wide
      title={text.dialogTitle}
      onClose={onClose}
      closeLabel={messages.common.close}
      footer={<Button onClick={onClose}>{messages.common.close}</Button>}
    >
      <div className="usage-prices">
        <p>{text.hint}</p>
        <AddModel
          text={text}
          locale={locale}
          knownIds={rows.map((row) => row.id)}
          onAdd={(id, input, output) => {
            onChange({ ...overrides, [id]: { inputPerMTok: input, outputPerMTok: output } });
            setAnnouncement(fill(text.added, { model: id }));
          }}
        />
        <h3 className="usage-table__title">{text.listHeading}</h3>
        {rows.length >= SEARCH_FROM && (
          <TextField
            label={text.search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        )}
        <p className="sr-only" role="status">
          {announcement}
        </p>
        {visible.length === 0 ? (
          <p>{text.noMatch}</p>
        ) : (
          <ul className="usage-prices__list" aria-label={text.listHeading}>
            {visible.map((row) => (
              <PriceRow
                key={row.id}
                row={row}
                text={text}
                locale={locale}
                onSave={(input, output) => setPrice(row, input, output)}
                onClear={() => clear(row)}
              />
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function sourceBadge(source: PriceSource, text: Text) {
  if (source === PriceSource.None) return <Badge tone={BadgeTone.Warning}>{text.source.none}</Badge>;
  if (source === PriceSource.Own) return <Badge tone={BadgeTone.Accent}>{text.source.own}</Badge>;
  return <Badge>{text.source.table}</Badge>;
}

function PriceRow({
  row,
  text,
  locale,
  onSave,
  onClear,
}: {
  readonly row: PriceRowData;
  readonly text: Text;
  readonly locale: Locale;
  readonly onSave: (input: number, output: number) => void;
  readonly onClear: () => void;
}) {
  const [input, setInput] = useState(draftOf(row.input, locale));
  const [output, setOutput] = useState(draftOf(row.output, locale));
  const [submitted, setSubmitted] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);
  const inputId = `${row.id}-input`;
  const outputId = `${row.id}-output`;

  // Depois de salvar ou voltar ao preço da tabela, os campos mostram o preço que ficou valendo.
  useEffect(() => {
    setInput(draftOf(row.input, locale));
    setOutput(draftOf(row.output, locale));
    setSubmitted(false);
  }, [row.input, row.output, locale]);

  const inputPrice = parsePrice(input);
  const outputPrice = parsePrice(output);

  function save(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (inputPrice === null || outputPrice === null) return;
    onSave(inputPrice, outputPrice);
  }

  const note =
    row.source !== PriceSource.None || row.note === null
      ? null
      : row.note === UnpricedKind.PromptSize
        ? text.notes.promptSize
        : text.notes.unconfirmed;

  return (
    <li
      className={
        row.source === PriceSource.None ? "usage-prices__row usage-prices__row--missing" : "usage-prices__row"
      }
    >
      <form onSubmit={save} noValidate aria-label={row.name}>
        <div className="usage-prices__head">
          <span className="usage-prices__name">
            <strong>{row.name}</strong>
            {row.name !== row.id && <code>{row.id}</code>}
          </span>
          {sourceBadge(row.source, text)}
        </div>
        {note !== null && <p className="usage-prices__note">{note}</p>}
        <div className="usage-prices__fields">
          <PriceInput
            id={inputId}
            label={text.inputShort}
            accessibleLabel={fill(text.inputFor, { model: row.name })}
            value={input}
            onChange={setInput}
            error={submitted && inputPrice === null ? text.invalid : undefined}
            fieldRef={firstField}
          />
          <PriceInput
            id={outputId}
            label={text.outputShort}
            accessibleLabel={fill(text.outputFor, { model: row.name })}
            value={output}
            onChange={setOutput}
            error={submitted && outputPrice === null ? text.invalid : undefined}
          />
          <div className="usage-prices__actions">
            <Button
              type="submit"
              size="sm"
              variant={ButtonVariant.Primary}
              aria-label={fill(text.saveFor, { model: row.name })}
            >
              {text.save}
            </Button>
            {row.source === PriceSource.Own && (
              <Button
                size="sm"
                variant={ButtonVariant.Ghost}
                aria-label={fill(row.table === null ? text.removeFor : text.revertFor, { model: row.name })}
                onClick={() => {
                  onClear();
                  firstField.current?.focus();
                }}
              >
                {row.table === null ? text.remove : text.revert}
              </Button>
            )}
          </div>
        </div>
        {row.source === PriceSource.Own && row.table !== null && (
          <p className="usage-prices__note">
            {fill(text.tableLine, {
              input: formatPrice(row.table.input, locale),
              output: formatPrice(row.table.output, locale),
            })}
          </p>
        )}
      </form>
    </li>
  );
}

function PriceInput({
  id,
  label,
  accessibleLabel,
  value,
  onChange,
  error,
  fieldRef,
}: {
  readonly id: string;
  readonly label: string;
  readonly accessibleLabel: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly error: string | undefined;
  readonly fieldRef?: Ref<HTMLInputElement>;
}) {
  const errorId = `${id}-error`;
  return (
    <div className="usage-prices__field">
      <label className="ui-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        ref={fieldRef}
        id={id}
        className="ui-input"
        inputMode="decimal"
        autoComplete="off"
        aria-label={accessibleLabel}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {error !== undefined && (
        <span className="ui-field__error" id={errorId}>
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}

function AddModel({
  text,
  locale,
  knownIds,
  onAdd,
}: {
  readonly text: Text;
  readonly locale: Locale;
  readonly knownIds: readonly string[];
  readonly onAdd: (id: string, input: number, output: number) => void;
}) {
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const id = normalizeModelId(model);
  const inputPrice = parsePrice(input);
  const outputPrice = parsePrice(output);
  const nameError = id === "" ? text.invalidModel : knownIds.includes(id) ? text.duplicate : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (nameError !== undefined || inputPrice === null || outputPrice === null) return;
    onAdd(id, inputPrice, outputPrice);
    setModel("");
    setInput("");
    setOutput("");
    setSubmitted(false);
  }

  return (
    <form className="usage-prices__add" onSubmit={submit} noValidate aria-labelledby="usage-prices-add-title">
      <h3 className="usage-table__title" id="usage-prices-add-title">
        {text.addHeading}
      </h3>
      <div className="usage-prices__add-fields">
        <TextField
          label={text.model}
          value={model}
          onChange={(event) => setModel(event.target.value)}
          error={submitted ? nameError : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <TextField
          label={text.input}
          inputMode="decimal"
          placeholder={locale === Locale.PtBr ? "0,00" : "0.00"}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          error={submitted && inputPrice === null ? text.invalid : undefined}
        />
        <TextField
          label={text.output}
          inputMode="decimal"
          placeholder={locale === Locale.PtBr ? "0,00" : "0.00"}
          value={output}
          onChange={(event) => setOutput(event.target.value)}
          error={submitted && outputPrice === null ? text.invalid : undefined}
        />
        <div className="usage-prices__add-button">
          <Button type="submit">{text.add}</Button>
        </div>
      </div>
      <p className="usage-prices__note">{text.modelHint}</p>
    </form>
  );
}
