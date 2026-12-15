// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SampleVariant, sampleReport } from "../src/dev/statusSample";
import { AccountsView } from "../src/features/status";
import { CapacityTable } from "../src/features/status/CapacityTable";
import { computeCapacity } from "../src/features/status/capacity";
import { statusMessagesFor } from "../src/features/status/messages";
import { readAccounts } from "../src/features/status/model";
import { Locale } from "../src/i18n";
import { createCcaGateway } from "../src/platform/cca";
import { createStartupGateway } from "../src/platform/startup";

afterEach(cleanup);

const NOW = new Date("2026-03-02T12:00:00.000Z");

function table(variant: SampleVariant, locale: Locale) {
  const capacity = computeCapacity(readAccounts(sampleReport(NOW, variant), NOW));
  render(createElement(CapacityTable, { capacity, messages: statusMessagesFor(locale), locale }));
}

describe("capacity table", () => {
  it("given the decided example in pt-BR, when shown, then it has the columns, the spares and the total of 50,8%", () => {
    table(SampleVariant.Total, Locale.PtBr);

    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual([
      "Conta",
      "5 h usado",
      "Semana usado",
      "Livre 5 h",
      "Livre semana",
      "Sobra da conta",
    ]);
    const rows = screen.getAllByRole("row");
    const first = within(rows[1] as HTMLElement)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(first).toEqual(["0%", "33%", "100%", "67%", "100%"]);
    const foot = rows[rows.length - 1] as HTMLElement;
    expect(within(foot).getByText("Total")).toBeDefined();
    expect(within(foot).getByText("50,8%")).toBeDefined();
    expect(screen.getByText("Total calculado com 4 de 4 contas.")).toBeDefined();
  });

  it("given the same example in en-US, when shown, then text and number format follow the language", () => {
    table(SampleVariant.Total, Locale.En);

    expect(screen.getByText("Account spare")).toBeDefined();
    expect(screen.getByText("50.8%")).toBeDefined();
    expect(screen.getByText("Total calculated from 4 of 4 accounts.")).toBeDefined();
  });

  it("given accounts without reading and one used up, when shown, then states and text replace the numbers and the count says how many entered", () => {
    table(SampleVariant.States, Locale.PtBr);

    expect(screen.getByText("Total calculado com 2 de 5 contas.")).toBeDefined();
    const blocked = screen.getByRole("row", { name: /Conta B/ });
    expect(within(blocked).getByText("Janela esgotada")).toBeDefined();
    expect(within(blocked).getByText("0%", { selector: "strong" })).toBeDefined();
    for (const [name, state] of [
      ["Conta C", "Sem medida"],
      ["Conta D", "Sem login"],
      ["Conta E", "Outra identidade"],
    ] as const) {
      const row = screen.getByRole("row", { name: new RegExp(name) });
      expect(within(row).getByText(state)).toBeDefined();
      expect(within(row).getAllByText("Sem número")).toHaveLength(4);
    }
  });

  it("given a single account, when shown, then the count is singular", () => {
    table(SampleVariant.Single, Locale.En);

    expect(screen.getByText("Total calculated from 1 of 1 account.")).toBeDefined();
  });

  it("given no account with a reading, when shown, then it says there is no total instead of zero", () => {
    const capacity = computeCapacity([]);
    render(
      createElement(CapacityTable, {
        capacity,
        messages: statusMessagesFor(Locale.PtBr),
        locale: Locale.PtBr,
      }),
    );

    expect(screen.getByText("Nenhuma conta tem leitura ainda, então não há total.")).toBeDefined();
    expect(screen.queryByText("0%")).toBeNull();
  });

  it("given the accounts screen, when it opens, then the table appears with the total", async () => {
    const invoke = async (command: string) => {
      if (command === "cca_status") return sampleReport(new Date(), SampleVariant.Total);
      return false;
    };
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.PtBr,
        timeZone: "UTC",
      }),
    );

    expect(await screen.findByRole("heading", { name: "Uso total das contas" })).toBeDefined();
    expect(screen.getByText("50,8%")).toBeDefined();
  });

  it("given the account with the week at 99%, when shown, then its spare is 1% and not the average of the free values", () => {
    table(SampleVariant.Total, Locale.PtBr);

    const row = screen.getByRole("row", { name: /Conta 2/ });
    expect(within(row).getByText("1%", { selector: "strong" })).toBeDefined();
    expect(within(row).queryByText("50,5%")).toBeNull();
  });

  it("given an old cca that does not report the spare, when shown, then a discreet note says the fullest window is used", () => {
    table(SampleVariant.TotalLegacy, Locale.PtBr);

    expect(screen.getByText(/ainda não informa a sobra calculada pela troca automática/)).toBeDefined();
    expect(screen.getByText("23,5%")).toBeDefined();
  });

  it("given a cca that reports the spare, when shown, then there is no estimate note", () => {
    table(SampleVariant.Total, Locale.PtBr);

    expect(screen.queryByText(/ainda não informa a sobra/)).toBeNull();
  });

  it("given the explanation, when shown in both languages, then it says what the spare means in plain words", () => {
    table(SampleVariant.Total, Locale.PtBr);
    expect(
      screen.getByText(/o quanto ainda dá para gastar nela antes de a troca automática sair dela/i),
    ).toBeDefined();
    cleanup();
    table(SampleVariant.Total, Locale.En);
    expect(
      screen.getByText(/how much you can still spend on it before automatic swap moves away from it/i),
    ).toBeDefined();
  });
});
