import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Badge, BadgeTone } from "./Badge";
import { Button, ButtonVariant } from "./Button";
import { cx } from "./cx";

export interface MultiSelectOption {
  readonly value: string;
  readonly label: string;
}

export interface MultiSelectLabels {
  /** Nome do campo, acima do botão. */
  readonly label: string;
  /** Texto do botão e da primeira opção quando nada está filtrado. */
  readonly all: string;
  /** Texto do botão com mais de uma escolha; `{count}` vira o número. */
  readonly count: string;
  readonly search: string;
  readonly searchEmpty: string;
  readonly clear: string;
}

/** A busca só aparece quando há opções demais para ler de uma vez. */
export const SEARCH_FROM = 6;

const fill = (template: string, count: number) => template.replace("{count}", String(count));

/**
 * Escolha de várias opções num popover: botão que mostra o resumo, "todas" como primeira opção, caixas de seleção
 * nativas (espaço marca, setas andam entre as opções), busca quando há muitas e "limpar". `value` vazio quer dizer
 * "todas". Esc fecha e devolve o foco ao botão; sair do popover com Tab ou clicar fora também fecha.
 */
export function MultiSelect({
  labels,
  options,
  value,
  onChange,
}: {
  readonly labels: MultiSelectLabels;
  readonly options: readonly MultiSelectOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLFieldSetElement>(null);
  const searchable = options.length > SEARCH_FROM;

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("[data-nav]")?.focus();
  }, [open]);

  const chosen = options.filter((option) => value.includes(option.value));
  const summary =
    chosen.length === 0
      ? labels.all
      : chosen.length === 1
        ? (chosen[0]?.label ?? labels.all)
        : fill(labels.count, chosen.length);
  const needle = query.trim().toLocaleLowerCase();
  const visible =
    needle === "" ? options : options.filter((option) => option.label.toLocaleLowerCase().includes(needle));

  function close(returnFocus: boolean) {
    setOpen(false);
    setQuery("");
    if (returnFocus) trigger.current?.focus();
  }

  function toggle(optionValue: string) {
    onChange(value.includes(optionValue) ? value.filter((v) => v !== optionValue) : [...value, optionValue]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLFieldSetElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      return close(true);
    }
    const inSearch = event.target instanceof HTMLInputElement && event.target.type === "search";
    const keys = ["ArrowDown", "ArrowUp", ...(inSearch ? [] : ["Home", "End"])];
    if (!keys.includes(event.key)) return;
    const stops = [...(panel.current?.querySelectorAll<HTMLElement>("[data-nav]") ?? [])].filter(
      (element) => !(element instanceof HTMLButtonElement && element.disabled),
    );
    const at = stops.indexOf(event.target as HTMLElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? stops.length - 1
          : Math.min(stops.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)));
    event.preventDefault();
    stops[next]?.focus();
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: o envoltório só observa a saída do foco e repassa Esc e setas das caixas que contém
    <div
      className="ui-multiselect"
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
    >
      <div className="ui-field">
        <span className="ui-field__label" id={`${id}-label`}>
          {labels.label}
        </span>
        <button
          ref={trigger}
          type="button"
          className="ui-select ui-multiselect__trigger"
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          aria-labelledby={`${id}-label ${id}-value`}
          onClick={() => (open ? close(false) : setOpen(true))}
        >
          <span id={`${id}-value`} className="ui-multiselect__value">
            {summary}
          </span>
          {chosen.length > 1 && <Badge tone={BadgeTone.Accent}>{chosen.length}</Badge>}
        </button>
      </div>
      {open && (
        <fieldset
          ref={panel}
          id={`${id}-panel`}
          className="ui-multiselect__panel"
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          <legend className="sr-only">{labels.label}</legend>
          {searchable && (
            <input
              data-nav
              type="search"
              className="ui-input ui-multiselect__search"
              aria-label={labels.search}
              placeholder={labels.search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          <label className={cx("ui-multiselect__option", chosen.length === 0 && "is-checked")}>
            <input data-nav type="checkbox" checked={chosen.length === 0} onChange={() => onChange([])} />
            <span>{labels.all}</span>
          </label>
          <div className="ui-multiselect__list">
            {visible.map((option) => {
              const checked = value.includes(option.value);
              return (
                <label className={cx("ui-multiselect__option", checked && "is-checked")} key={option.value}>
                  <input data-nav type="checkbox" checked={checked} onChange={() => toggle(option.value)} />
                  <span>{option.label}</span>
                </label>
              );
            })}
            {visible.length === 0 && <p className="ui-multiselect__empty">{labels.searchEmpty}</p>}
          </div>
          <div className="ui-multiselect__footer">
            <Button
              data-nav
              variant={ButtonVariant.Ghost}
              size="sm"
              disabled={chosen.length === 0}
              onClick={() => onChange([])}
            >
              {labels.clear}
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
