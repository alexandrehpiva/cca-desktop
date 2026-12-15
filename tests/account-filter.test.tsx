// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import statusFixture from "../contracts/fixtures/status.v1.json" with { type: "json" };
import type { Result } from "../src/contracts/gateway";
import type { SwapRecord } from "../src/contracts/swapLog";
import { type UsageBucket, type UsageReport, usageReportSchema } from "../src/contracts/usage";
import { localAccountFilterStore, resolveSelection, UNASSIGNED } from "../src/features/account-filter";
import { HistoryScreen } from "../src/features/history";
import { applyFilter, NO_FILTER, Period } from "../src/features/history/model";
import { formatUsd } from "../src/features/usage/format";
import { localOverrideStore } from "../src/features/usage/overrides";
import { bundledPriceTable } from "../src/features/usage/pricing";
import { UsageScreen } from "../src/features/usage/UsageScreen";
import type { UsagePort } from "../src/features/usage/useUsage";
import { Locale } from "../src/i18n";
import { createCcaGateway } from "../src/platform/cca";
import { createInsightsPort } from "../src/platform/history";

const TODAY = "2026-12-14";
const FILTER_KEY = "test.accounts";

/** Um grupo de um dia com só entrada, no modelo de preço conhecido (US$ 4 por milhão de tokens de entrada). */
function bucket(accountId: string | null, day: string, inputTokens: number): UsageBucket {
  return {
    day,
    accountId,
    model: "claude-opus-5-5",
    fast: false,
    inferenceGeo: null,
    attribution: accountId === null ? "unknown" : "recorded",
    responses: 1,
    inputTokens,
    outputTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    cacheReadTokens: 0,
    webSearchRequests: 0,
  };
}

function report(buckets: UsageBucket[]): UsageReport {
  return usageReportSchema.parse({
    version: 1,
    generatedAt: "2026-12-14T12:00:00.000Z",
    from: "2026-11-15",
    to: TODAY,
    timeZone: "UTC",
    coveredSince: null,
    attribution: {
      recorded: { responses: 0, tokens: 0, percent: 0 },
      timeline: { responses: 0, tokens: 0, percent: 0 },
      unknown: { responses: 0, tokens: 0, percent: 0 },
    },
    scan: {
      filesTotal: 1,
      filesRead: 1,
      newResponses: 0,
      duplicateResponses: 0,
      skippedLines: 0,
      refreshed: true,
    },
    buckets,
  });
}

const THREE = report([
  bucket("alpha", "2026-12-10", 1_000_000),
  bucket("beta", "2026-12-11", 2_000_000),
  bucket("gamma", "2026-12-12", 3_000_000),
  bucket(null, "2026-12-13", 500_000),
]);

const ok = <T,>(value: T): Result<T> => ({ ok: true, value });

function usagePort(data: UsageReport): UsagePort {
  return {
    probeCompatibility: async () => ok({ kind: "current", ccaVersion: "0.6.0", features: ["usage-tokens"] }),
    readUsage: async () => ok(data),
  };
}

function showUsage(data: UsageReport, locale: Locale = Locale.PtBr) {
  return render(
    createElement(UsageScreen, {
      port: usagePort(data),
      locale,
      table: bundledPriceTable,
      today: () => TODAY,
      overrideStore: localOverrideStore(window.localStorage),
      accountFilterStore: localAccountFilterStore(FILTER_KEY, window.localStorage),
    }),
  );
}

const trigger = () => screen.getByRole("button", { name: /Contas/ });
const open = () => fireEvent.click(trigger());
const pick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
/** Valor do cartão de custo (o espaço do dinheiro é inseparável, então compara só o texto). */
const costShown = () => screen.getByText("Custo estimado").nextElementSibling?.textContent;
const byAccountRows = () =>
  within(screen.getByRole("region", { name: "Por conta" }))
    .getAllByRole("rowheader")
    .map((row) => row.textContent);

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

describe("account filter: regras de escolha", () => {
  it("given stored ids that no longer exist, when resolved, then they are ignored and nothing left means all", () => {
    expect(resolveSelection(["alpha", "ghost"], ["alpha", "beta", "gamma"])).toEqual(["alpha"]);
    expect(resolveSelection(["ghost"], ["alpha", "beta"])).toEqual([]);
  });

  it("given every account chosen, when resolved, then it is the same as all", () => {
    expect(resolveSelection(["alpha", "beta"], ["alpha", "beta"])).toEqual([]);
  });

  it("given unreadable stored content, when read, then the choice is all", () => {
    window.localStorage.setItem(FILTER_KEY, "{not json");
    expect(localAccountFilterStore(FILTER_KEY, window.localStorage).read()).toEqual([]);
  });
});

describe("account filter: tela Consumo", () => {
  it("given three accounts, when two are chosen, then totals, cost, table and chart cover only those two", async () => {
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    expect(costShown()).toBe(formatUsd(26, Locale.PtBr)); // 6,5 mi de entrada a US$ 4/mi

    open();
    pick("alpha");
    pick("gamma");

    expect(byAccountRows().sort()).toEqual(["alpha", "gamma"]);
    expect(costShown()).toBe(formatUsd(16, Locale.PtBr)); // 4 mi
    expect(screen.getByText(/^4\smi$/)).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /: 4\smi no total, com o maior em 12 de dez\. \(3\smi\)/ }),
    ).toBeTruthy();
    expect(trigger().textContent).toContain("2 contas");
  });

  it("given a filter, when All accounts is picked, then everything comes back", async () => {
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    open();
    pick("beta");
    expect(byAccountRows()).toEqual(["beta"]);

    pick("Todas as contas");

    expect(byAccountRows()).toHaveLength(4);
    expect(trigger().textContent).toContain("Todas as contas");
  });

  it("given the no-account row, when only it is chosen, then it is its own option with its own tokens", async () => {
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    open();

    pick("Sem conta");

    expect(byAccountRows()).toEqual(["Sem conta"]);
    expect(costShown()).toBe(formatUsd(2, Locale.PtBr)); // 0,5 mi
  });

  it("given a stored choice, when the screen opens again, then the same accounts are still chosen", async () => {
    const first = showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    open();
    pick("beta");
    first.unmount();

    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });

    expect(byAccountRows()).toEqual(["beta"]);
    expect(trigger().textContent).toContain("beta");
  });

  it("given a stored account that was removed, when the screen opens, then it is ignored without a word and, if nothing is left, all show", async () => {
    window.localStorage.setItem(FILTER_KEY, JSON.stringify(["ghost", "gamma"]));
    const kept = showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    expect(byAccountRows()).toEqual(["gamma"]);
    kept.unmount();

    window.localStorage.setItem(FILTER_KEY, JSON.stringify(["ghost"]));
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });

    expect(byAccountRows()).toHaveLength(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("given more than six accounts, when the list opens, then a search narrows it and says when nothing matches", async () => {
    const names = ["ana", "bia", "caio", "davi", "eva", "fabio", "gui", "hana"];
    showUsage(report(names.map((name, index) => bucket(name, "2026-12-10", (index + 1) * 100_000))));
    await screen.findByRole("region", { name: "Por conta" });
    open();

    const search = screen.getByRole("searchbox", { name: "Buscar conta" });
    fireEvent.change(search, { target: { value: "ha" } });
    expect(screen.queryByRole("checkbox", { name: "ana" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "hana" })).toBeTruthy();

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("Nenhuma conta encontrada")).toBeTruthy();
  });

  it("given six accounts or fewer, when the list opens, then there is no search", async () => {
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    open();

    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("given a filter, when Clear is used, then the choice goes back to all", async () => {
    showUsage(THREE);
    await screen.findByRole("region", { name: "Por conta" });
    open();
    pick("alpha");

    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));

    expect(byAccountRows()).toHaveLength(4);
  });

  it("given the list open, when keys are used, then arrows move, space marks, Esc closes and focus returns to the button", async () => {
    showUsage(THREE, Locale.En);
    await screen.findByRole("region", { name: "By account" });
    const button = screen.getByRole("button", { name: /Accounts/ });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const all = screen.getByRole("checkbox", { name: "All accounts" });
    await waitFor(() => expect(document.activeElement).toBe(all));

    fireEvent.keyDown(all, { key: "ArrowDown" });
    const alpha = screen.getByRole("checkbox", { name: "alpha" });
    expect(document.activeElement).toBe(alpha);
    fireEvent.click(alpha); // o espaço sobre uma caixa nativa vira este clique
    expect(
      within(screen.getByRole("region", { name: "By account" }))
        .getAllByRole("rowheader")
        .map((row) => row.textContent),
    ).toEqual(["alpha"]);

    fireEvent.keyDown(alpha, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Clear" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("checkbox", { name: "alpha" })).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("given a single account, when the screen opens, then there is nothing to filter and no filter shows", async () => {
    showUsage(report([bucket("solo", "2026-12-10", 1_000_000)]));
    await screen.findByRole("region", { name: "Por conta" });

    expect(screen.queryByRole("button", { name: /Contas/ })).toBeNull();
  });
});

describe("account filter: tela Histórico", () => {
  const swap = (id: string, from: string | null, to: string): SwapRecord => ({
    id,
    kind: "swap",
    from,
    to,
    startedAt: "2026-12-14T09:00:00.000Z",
    finishedAt: "2026-12-14T09:00:02.000Z",
    outcome: "committed",
    reason: null,
    failedStep: null,
  });
  const records = [
    swap("r1", "work-a", "work-b"),
    swap("r2", "work-b", "personal"),
    swap("r3", null, "work-a"),
  ];

  it("given swaps between accounts, when filtered, then a swap shows if either end is a chosen account", () => {
    const shown = (accounts: string[]) =>
      applyFilter(
        records,
        { ...NO_FILTER, period: Period.All, accounts },
        new Date("2026-12-15T00:00:00.000Z"),
      ).map((record) => record.id);

    expect(shown(["personal"])).toEqual(["r2"]);
    expect(shown(["work-b"]).sort()).toEqual(["r1", "r2"]);
    expect(shown([UNASSIGNED])).toEqual(["r3"]);
    expect(shown([]).sort()).toEqual(["r1", "r2", "r3"]);
  });

  it("given the journal on screen, when one account is chosen, then only the swaps that touch it are listed", async () => {
    const invoke = async (command: string, args?: Record<string, unknown>) => {
      if (command === "cca_status") return statusFixture;
      if (command === "cca_read") {
        if (args?.reading === "swap-log") return records;
        if (args?.reading === "guard-status") return { version: 1, paused: null, lastCheck: null };
        if (args?.reading === "auto-status")
          return {
            version: 1,
            lastTickAt: null,
            sinceTickSeconds: null,
            silentLimitSeconds: 900,
            silent: false,
            nextCheckAt: null,
            lastMeasuredAt: null,
          };
        return {
          version: 1,
          up: false,
          port: 0,
          startedAt: null,
          scheduled: false,
          installedInSettings: false,
          settingsPointsToRouter: false,
        };
      }
      throw new Error(`unexpected command ${command}`);
    };
    render(
      <HistoryScreen
        insights={createInsightsPort(invoke)}
        status={createCcaGateway(invoke)}
        schedules={{ changeSchedule: async () => ({ ok: true, value: { ok: true } }) }}
        locale={Locale.PtBr}
        accountFilterStore={localAccountFilterStore("test.history", window.localStorage)}
        now={() => new Date("2026-12-15T12:00:00.000Z")}
      />,
    );
    await screen.findAllByRole("row");
    expect(screen.getAllByRole("row")).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: /Contas/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /personal|Pessoal/i }));

    expect(screen.getAllByRole("row")).toHaveLength(2);
  });
});
