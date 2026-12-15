// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import usageFixture from "../contracts/fixtures/usage.v1.json" with { type: "json" };
import type { Result } from "../src/contracts/gateway";
import { usageReportSchema } from "../src/contracts/usage";
import { localOverrideStore } from "../src/features/usage/overrides";
import { buildPriceRows, PriceSource, parsePrice } from "../src/features/usage/priceList";
import { bundledPriceTable } from "../src/features/usage/pricing";
import { UsageScreen } from "../src/features/usage/UsageScreen";
import type { UsagePort } from "../src/features/usage/useUsage";
import { Locale } from "../src/i18n";
import type { Compatibility } from "../src/platform/cca";

const STORAGE_KEY = "cca-desktop.price-overrides";
const current: Compatibility = { kind: "current", ccaVersion: "0.6.0", features: ["usage-tokens"] };
const base = usageReportSchema.parse(usageFixture);
const first = base.buckets[0] as (typeof base.buckets)[number];

/** Consumo fictício com modelos sem preço: um da tabela de "sem preço único" e dois que só existem nas configurações locais. */
const withLocalModels = {
  ...base,
  buckets: [
    ...base.buckets.filter((row) => row.model !== "claude-future-model-9"),
    { ...first, model: "claude-haiku-5-5" },
    { ...first, model: "local-model-low" },
    { ...first, model: "local-model-medium" },
  ],
};

const ok = <T,>(value: T): Result<T> => ({ ok: true, value });
const port = (report = withLocalModels): UsagePort => ({
  probeCompatibility: async () => ok(current),
  readUsage: async () => ok(report),
});

function show(locale: Locale = Locale.En, report = withLocalModels) {
  return render(
    createElement(UsageScreen, {
      port: port(report),
      locale,
      table: bundledPriceTable,
      today: () => "2026-12-14",
      overrideStore: localOverrideStore(window.localStorage),
    }),
  );
}

/** Nomes das linhas da lista, de cima para baixo. */
function listedNames(dialog: HTMLElement) {
  return within(within(dialog).getByRole("list", { name: "Known models" }))
    .getAllByRole("form")
    .map((form) => form.getAttribute("aria-label"));
}

async function openDialog() {
  await screen.findByText(/No price for:/);
  fireEvent.click(screen.getAllByRole("button", { name: "Adjust a price" })[0] as HTMLElement);
  return screen.findByRole("dialog");
}

const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}").models;

beforeEach(() => {
  window.localStorage.clear();
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

describe("price dialog: list of every known model", () => {
  it("given table models and models seen in use, when the dialog opens, then both are listed with price and origin", async () => {
    show();
    const dialog = await openDialog();

    const opus = within(dialog).getByRole("form", { name: "Claude Opus 5.5" });
    expect(within(opus).getByText("Table")).toBeTruthy();
    expect((within(opus).getByLabelText("Input price of Claude Opus 5.5") as HTMLInputElement).value).toBe(
      "4",
    );
    expect((within(opus).getByLabelText("Output price of Claude Opus 5.5") as HTMLInputElement).value).toBe(
      "20",
    );
    // Um modelo da tabela que não foi usado no período também aparece.
    expect(within(dialog).getByRole("form", { name: "Claude Opus 4.1" })).toBeTruthy();
    expect(within(dialog).getByRole("form", { name: "local-model-low" })).toBeTruthy();
  });

  it("given models without a price, when the dialog opens, then they come first, marked, and nothing is invented", async () => {
    show();
    const dialog = await openDialog();

    const names = listedNames(dialog);
    expect(names.slice(0, 3)).toEqual(["claude-haiku-5-5", "local-model-low", "local-model-medium"]);
    const low = within(dialog).getByRole("form", { name: "local-model-low" });
    expect(within(low).getByText("No price")).toBeTruthy();
    expect((within(low).getByLabelText("Input price of local-model-low") as HTMLInputElement).value).toBe("");
  });

  it("given a model with no single price, when listed, then it says the price depends on the prompt size", async () => {
    show();
    const dialog = await openDialog();

    const haiku = within(dialog).getByRole("form", { name: "claude-haiku-5-5" });
    expect(within(haiku).getByText(/changes with the prompt size/)).toBeTruthy();
    expect((within(haiku).getByLabelText("Input price of claude-haiku-5-5") as HTMLInputElement).value).toBe(
      "",
    );
  });

  it("given a long list, when the person types in the search, then only the matching models stay", async () => {
    show();
    const dialog = await openDialog();

    fireEvent.change(within(dialog).getByLabelText("Search models"), { target: { value: "sonnet" } });

    const names = listedNames(dialog);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => /sonnet/i.test(name ?? ""))).toBe(true);

    fireEvent.change(within(dialog).getByLabelText("Search models"), { target: { value: "zzz" } });
    expect(within(dialog).getByText("No model with that name.")).toBeTruthy();
  });
});

describe("price dialog: edit, revert and add", () => {
  it("given a table model, when its price is edited and saved, then it shows as the person's and is kept on this computer", async () => {
    show();
    const dialog = await openDialog();
    const opus = within(dialog).getByRole("form", { name: "Claude Opus 5.5" });

    fireEvent.change(within(opus).getByLabelText("Input price of Claude Opus 5.5"), {
      target: { value: "1,5" },
    });
    fireEvent.click(within(opus).getByRole("button", { name: "Save the price of Claude Opus 5.5" }));

    await waitFor(() => expect(within(opus).getByText("Your price")).toBeTruthy());
    expect(stored()).toEqual({ "claude-opus-5-5": { inputPerMTok: 1.5, outputPerMTok: 20 } });
    expect(within(opus).getByText(/In the table: \$4\.00 input and \$20\.00 output\./)).toBeTruthy();
  });

  it("given a price of the person on a table model, when they go back to the table price, then the price and the cost follow the table", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, models: { "claude-opus-5-5": { inputPerMTok: 1, outputPerMTok: 2 } } }),
    );
    show();
    const dialog = await openDialog();
    const opus = within(dialog).getByRole("form", { name: "Claude Opus 5.5" });
    expect(within(opus).getByText("Your price")).toBeTruthy();

    fireEvent.click(
      within(opus).getByRole("button", { name: "Put Claude Opus 5.5 back to the table price" }),
    );

    await waitFor(() => expect(within(opus).getByText("Table")).toBeTruthy());
    expect((within(opus).getByLabelText("Input price of Claude Opus 5.5") as HTMLInputElement).value).toBe(
      "4",
    );
    expect(stored()).toEqual({});
  });

  it("given a model without a price, when the person fills it, then the cost and the warning are recalculated", async () => {
    show();
    const dialog = await openDialog();
    const low = within(dialog).getByRole("form", { name: "local-model-low" });

    fireEvent.change(within(low).getByLabelText("Input price of local-model-low"), {
      target: { value: "0.5" },
    });
    fireEvent.change(within(low).getByLabelText("Output price of local-model-low"), {
      target: { value: "0" },
    });
    fireEvent.click(within(low).getByRole("button", { name: "Save the price of local-model-low" }));

    await waitFor(() =>
      expect(screen.getByText(/No price for: claude-haiku-5-5, local-model-medium\./)).toBeTruthy(),
    );
    expect(stored()).toEqual({ "local-model-low": { inputPerMTok: 0.5, outputPerMTok: 0 } });
    // Sai do topo: o que ainda falta continua primeiro.
    const names = listedNames(dialog);
    expect(names.indexOf("local-model-low")).toBeGreaterThan(names.indexOf("local-model-medium"));
  });

  it("given a new model name, when it is added with valid prices, then it is listed as the person's", async () => {
    show();
    const dialog = await openDialog();
    const add = within(dialog).getByRole("form", { name: "Add a model" });

    fireEvent.change(within(add).getByLabelText("Model"), { target: { value: "Brand-New-Model[1m]" } });
    fireEvent.change(within(add).getByLabelText("Input price"), { target: { value: "2" } });
    fireEvent.change(within(add).getByLabelText("Output price"), { target: { value: "8" } });
    fireEvent.click(within(add).getByRole("button", { name: "Add" }));

    const row = await within(dialog).findByRole("form", { name: "brand-new-model" });
    expect(within(row).getByText("Your price")).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "Remove the price you set for brand-new-model" }),
    ).toBeTruthy();
    expect(stored()["brand-new-model"]).toEqual({ inputPerMTok: 2, outputPerMTok: 8 });
  });

  it("given an invalid entry, when saved, then each field says what is wrong and nothing is stored", async () => {
    show();
    const dialog = await openDialog();
    const add = within(dialog).getByRole("form", { name: "Add a model" });

    fireEvent.click(within(add).getByRole("button", { name: "Add" }));
    expect(within(add).getByText("Enter the model name.")).toBeTruthy();
    expect(within(add).getAllByText(/Enter a number of zero or more/)).toHaveLength(2);

    fireEvent.change(within(add).getByLabelText("Model"), { target: { value: "claude-opus-5-5" } });
    fireEvent.change(within(add).getByLabelText("Input price"), { target: { value: "-1" } });
    fireEvent.change(within(add).getByLabelText("Output price"), { target: { value: "abc" } });
    fireEvent.click(within(add).getByRole("button", { name: "Add" }));
    expect(within(add).getByText(/already in the list/)).toBeTruthy();
    expect(within(add).getAllByText(/Enter a number of zero or more/)).toHaveLength(2);
    expect((within(add).getByLabelText("Input price") as HTMLInputElement).getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(stored()).toEqual({});
  });

  it("given a row edited with a negative or empty price, when saved, then the row shows the error and keeps the old price", async () => {
    show();
    const dialog = await openDialog();
    const opus = within(dialog).getByRole("form", { name: "Claude Opus 5.5" });

    fireEvent.change(within(opus).getByLabelText("Output price of Claude Opus 5.5"), {
      target: { value: "" },
    });
    fireEvent.click(within(opus).getByRole("button", { name: "Save the price of Claude Opus 5.5" }));

    expect(within(opus).getByText(/Enter a number of zero or more/)).toBeTruthy();
    expect(stored()).toEqual({});
    expect(within(opus).getByText("Table")).toBeTruthy();
  });
});

describe("price dialog: warning keeps its own rule", () => {
  it("given only models with a price, when the screen opens, then there is no warning, even with the list of models available", async () => {
    const priced = { ...base, buckets: base.buckets.filter((row) => row.model !== "claude-future-model-9") };
    show(Locale.En, priced);

    await screen.findByRole("region", { name: "By account" });
    expect(screen.queryByText("The price table needs attention")).toBeNull();
  });

  it("given models without a price, when the screen opens, then the warning names exactly them", async () => {
    show();

    expect(
      await screen.findByText(/No price for: claude-haiku-5-5, local-model-low, local-model-medium\./),
    ).toBeTruthy();
  });

  it("given the Portuguese screen, when the dialog opens, then it reads in Portuguese with a comma as decimal", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, models: { "claude-opus-5-5": { inputPerMTok: 1.5, outputPerMTok: 2 } } }),
    );
    show(Locale.PtBr);
    await screen.findByText(/Sem preço para:/);
    fireEvent.click(screen.getAllByRole("button", { name: "Ajustar um preço" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");

    const opus = within(dialog).getByRole("form", { name: "Claude Opus 5.5" });
    expect(
      (within(opus).getByLabelText("Preço de entrada de Claude Opus 5.5") as HTMLInputElement).value,
    ).toBe("1,5");
    expect(within(opus).getByText("Seu preço")).toBeTruthy();
    expect(
      within(opus).getByRole("button", { name: "Voltar Claude Opus 5.5 ao preço da tabela" }),
    ).toBeTruthy();
  });
});

describe("price list model", () => {
  it("given prices typed by hand, when parsed, then zero is allowed and negatives, empties and infinities are not", () => {
    expect(parsePrice("0")).toBe(0);
    expect(parsePrice(" 3,25 ")).toBe(3.25);
    expect(parsePrice("2.5")).toBe(2.5);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("-1")).toBeNull();
    expect(parsePrice("1e3")).toBeNull();
    expect(parsePrice("9".repeat(400))).toBeNull();
  });

  it("given a price of the person only, when the list is built, then it is a row without a table to go back to", () => {
    const rows = buildPriceRows(
      bundledPriceTable,
      { "only-mine": { inputPerMTok: 1, outputPerMTok: 2 } },
      [],
    );
    const mine = rows.find((row) => row.id === "only-mine");
    expect(mine?.source).toBe(PriceSource.Own);
    expect(mine?.table).toBeNull();
  });
});
