// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import usageFixture from "../contracts/fixtures/usage.v1.json" with { type: "json" };
import usageEmpty from "../contracts/fixtures/usage-empty.v1.json" with { type: "json" };
import { CcaErrorCode } from "../src/contracts/errors";
import type { Result } from "../src/contracts/gateway";
import { type UsageReport, usageReportSchema } from "../src/contracts/usage";
import { localOverrideStore } from "../src/features/usage/overrides";
import { bundledPriceTable } from "../src/features/usage/pricing";
import { UsageScreen } from "../src/features/usage/UsageScreen";
import type { UsagePort } from "../src/features/usage/useUsage";
import { Locale } from "../src/i18n";
import type { Compatibility } from "../src/platform/cca";

const TODAY = "2026-12-14";
const full = usageReportSchema.parse(usageFixture);
const empty = usageReportSchema.parse(usageEmpty);
const current: Compatibility = { kind: "current", ccaVersion: "0.6.0", features: ["usage-tokens"] };

function port(
  compatibility: Result<Compatibility>,
  report: Result<UsageReport>,
): UsagePort & { reads: { from: string; to: string }[] } {
  const reads: { from: string; to: string }[] = [];
  return {
    reads,
    probeCompatibility: async () => compatibility,
    readUsage: async ({ from, to }) => {
      reads.push({ from, to });
      return report;
    },
  };
}

const ok = <T,>(value: T): Result<T> => ({ ok: true, value });

function show(usagePort: UsagePort, locale: Locale = Locale.PtBr, table = bundledPriceTable) {
  return render(
    createElement(UsageScreen, {
      port: usagePort,
      locale,
      table,
      today: () => TODAY,
      overrideStore: localOverrideStore(window.localStorage),
    }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  // O jsdom não implementa a janela modal nativa: abre e fecha como o navegador faria.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

describe("usage screen: tokens (AC-18)", () => {
  it("given a report, when the screen opens, then tokens are listed by account, model and day with each kind apart", async () => {
    show(port(ok(current), ok(full)));

    const byAccount = await screen.findByRole("region", { name: "Por conta" });
    expect(within(byAccount).getByRole("rowheader", { name: /work-a/ })).toBeTruthy();
    for (const kind of [
      "Entrada",
      "Saída",
      "Escrita de cache (5 min)",
      "Escrita de cache (1 h)",
      "Leitura de cache",
    ]) {
      expect(within(byAccount).getByRole("columnheader", { name: kind })).toBeTruthy();
    }
    expect(screen.getByRole("region", { name: "Por modelo" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Por dia" })).toBeTruthy();
  });

  it("given the chart, when read by a screen reader, then it has a name with the total and a text table as alternative", async () => {
    show(port(ok(current), ok(full)), Locale.En);

    const chart = await screen.findByRole("img", { name: /Tokens per day from/ });
    expect(chart.getAttribute("aria-label")).toMatch(/in total, with the highest on/);
    expect(screen.getByRole("region", { name: "By day" })).toBeTruthy();
  });

  it("given a chosen period, when the screen reads, then it asks the cca for those exact days", async () => {
    const usagePort = port(ok(current), ok(full));
    show(usagePort);
    await screen.findByRole("region", { name: "Por conta" });

    fireEvent.click(screen.getByRole("radio", { name: "7 dias" }));

    await waitFor(() => expect(usagePort.reads.at(-1)).toEqual({ from: "2026-12-08", to: "2026-12-14" }));
    expect(usagePort.reads[0]).toEqual({ from: "2026-11-15", to: "2026-12-14" });
  });
});

describe("usage screen: cost (AC-19, AC-20, AC-21)", () => {
  it("given a report, when the cost shows, then it says list price, the table date, the subscription warning and the scope", async () => {
    show(port(ok(current), ok(full)), Locale.En);

    await screen.findByText(/Equivalent at API list price/);
    expect(screen.getByText(/Price table of Dec 14, 2026/)).toBeTruthy();
    expect(screen.getByText(/A subscription is not billed per token/)).toBeTruthy();
    expect(screen.getByText(/Only this computer is counted/)).toBeTruthy();
  });

  it("given consumption with no account, when listed, then it is a separate row called no account", async () => {
    show(port(ok(current), ok(full)), Locale.En);

    const byAccount = await screen.findByRole("region", { name: "By account" });
    expect(within(byAccount).getByRole("rowheader", { name: /No account/ })).toBeTruthy();
  });

  it("given a model without a price, when listed, then it is marked no price and its tokens are said to be out of the cost", async () => {
    show(port(ok(current), ok(full)), Locale.En);

    const byModel = await screen.findByRole("region", { name: "By model" });
    const row = within(byModel).getByRole("rowheader", { name: "claude-future-model-9" }).closest("tr");
    expect(within(row as HTMLElement).getByText("No price")).toBeTruthy();
    expect(screen.getByText(/tokens from models without a price are not in this cost/)).toBeTruthy();
  });

  it("given a past period the cca already counted, when read, then the screen shows exactly the totals the cca gave", async () => {
    const past: UsageReport = {
      ...empty,
      from: "2026-01-01",
      to: "2026-01-31",
      coveredSince: "2026-01-02",
      buckets: [
        {
          day: "2026-01-02",
          accountId: "work-a",
          model: "claude-opus-5-5",
          fast: false,
          inferenceGeo: null,
          attribution: "recorded",
          responses: 3,
          inputTokens: 1_000_000,
          outputTokens: 0,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          cacheReadTokens: 0,
          webSearchRequests: 0,
        },
      ],
    };
    show(port(ok(current), ok(past)), Locale.En);

    const byAccount = await screen.findByRole("region", { name: "By account" });
    expect(within(byAccount).getAllByText("1,000,000", { selector: "td" }).length).toBeGreaterThan(0);
    expect(within(byAccount).getAllByText("$4.00").length).toBeGreaterThan(0);
  });
});

describe("usage screen: price table ages (AC-22)", () => {
  it("given a model in use with no price, when the screen opens, then it warns and the person can set a price", async () => {
    show(port(ok(current), ok(full)), Locale.En);

    expect(await screen.findByText(/No price for: claude-future-model-9/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Adjust a price" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Input price of claude-future-model-9"), {
      target: { value: "2" },
    });
    fireEvent.change(within(dialog).getByLabelText("Output price of claude-future-model-9"), {
      target: { value: "10" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save the price of claude-future-model-9" }));

    await waitFor(() => expect(screen.queryByText(/No price for:/)).toBeNull());
    expect(JSON.parse(window.localStorage.getItem("cca-desktop.price-overrides") ?? "{}").models).toEqual({
      "claude-future-model-9": { inputPerMTok: 2, outputPerMTok: 10 },
    });
  });

  it("given a table older than 45 days, when the screen opens, then it warns about the age", async () => {
    const old = { ...bundledPriceTable, retrievedAt: "2026-10-01" };
    show(
      port(
        ok(current),
        ok({ ...full, buckets: full.buckets.filter((row) => row.model !== "claude-future-model-9") }),
      ),
      Locale.En,
      old,
    );

    expect(await screen.findByText(/The table is 74 days old/)).toBeTruthy();
  });

  it("given a fresh table and every model priced, when the screen opens, then there is no warning", async () => {
    const priced = { ...full, buckets: full.buckets.filter((row) => row.model !== "claude-future-model-9") };
    show(port(ok(current), ok(priced)), Locale.En);

    await screen.findByRole("region", { name: "By account" });
    expect(screen.queryByText("The price table needs attention")).toBeNull();
  });

  it("given a price saved before, when the screen opens again, then it is still applied", async () => {
    window.localStorage.setItem(
      "cca-desktop.price-overrides",
      JSON.stringify({
        version: 1,
        models: { "claude-future-model-9": { inputPerMTok: 1, outputPerMTok: 1 } },
      }),
    );
    show(port(ok(current), ok(full)), Locale.En);

    await screen.findByRole("region", { name: "By account" });
    expect(screen.queryByText(/No price for:/)).toBeNull();
  });
});

describe("usage screen: states", () => {
  it("given a cca that does not count tokens, when the screen opens, then it asks to update cca and nothing breaks", async () => {
    show(port(ok({ kind: "legacy" }), ok(full)), Locale.En);

    expect(await screen.findByRole("heading", { name: "Update cca to see your usage" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("given a cca that refuses the command as unsupported, when read, then it is the same update state", async () => {
    const refused: Result<UsageReport> = {
      ok: false,
      error: { code: CcaErrorCode.Unsupported, detail: null, ccaCode: null },
    };
    show(port(ok(current), refused), Locale.En);

    expect(await screen.findByRole("heading", { name: "Update cca to see your usage" })).toBeTruthy();
  });

  it("given a reading that is slow, when the screen waits, then it shows progress and no number", () => {
    show(
      {
        probeCompatibility: () => new Promise(() => undefined),
        readUsage: () => new Promise(() => undefined),
      },
      Locale.En,
    );

    expect(screen.getByRole("heading", { name: "Reading your usage" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("given a failure, when the screen shows it, then it says what happened in plain words and offers to try again", async () => {
    const failure: Result<UsageReport> = {
      ok: false,
      error: { code: CcaErrorCode.TimedOut, detail: null, ccaCode: null },
    };
    const usagePort = port(ok(current), failure);
    show(usagePort, Locale.En);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/took too long/);
    await act(async () => fireEvent.click(within(alert).getByRole("button", { name: "Try again" })));
    expect(usagePort.reads.length).toBe(2);
  });

  it("given a period with no history, when the screen opens, then it shows the empty state without any total", async () => {
    show(port(ok(current), ok(empty)), Locale.En);

    expect(await screen.findByRole("heading", { name: "No usage in this period" })).toBeTruthy();
    expect(screen.queryByText(/Estimated cost/)).toBeNull();
  });

  it("given an invalid custom period, when applied, then the field says what is wrong and nothing is read", async () => {
    const usagePort = port(ok(current), ok(full));
    show(usagePort, Locale.En);
    await screen.findByRole("region", { name: "By account" });
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByText(/first not after the last/)).toBeTruthy();
    expect(usagePort.reads.at(-1)?.from).toBe("2026-11-15");
  });
});
