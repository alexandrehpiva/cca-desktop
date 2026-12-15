// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import plain from "../contracts/fixtures/status.v1.json" with { type: "json" };
import excluded from "../contracts/fixtures/status-excluded.v1.json" with { type: "json" };
import { statusReportSchema } from "../src/contracts/status";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { AccountsProvider, accountsExtension } from "../src/features/accounts";
import { AccountsView } from "../src/features/status";
import { readAccounts } from "../src/features/status/model";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createCcaGateway } from "../src/platform/cca";
import { createStartupGateway } from "../src/platform/startup";

type Call = { command: string; args: Record<string, unknown> | undefined };

beforeEach(() => {
  // O jsdom não implementa a janela modal nativa: abre e fecha como o navegador faria.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

afterEach(cleanup);

function open(state: string, locale: Locale = Locale.PtBr) {
  const native = createFixtureInvoke(
    `?scenario=ok&fixture=states&step=0&delay=0&demo=autoswap&state=${state}`,
  );
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    return native(command, args);
  };
  const gateway = createCcaGateway(invoke);
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => {} }));
  render(
    <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale }}>
      <AccountsView
        gateway={gateway}
        startup={createStartupGateway(invoke)}
        locale={locale}
        timeZone="UTC"
        extension={accountsExtension}
      />
    </AccountsProvider>,
  );
  return { calls };
}

const card = (name: RegExp) => screen.findByRole("article", { name });
const dialog = (name: RegExp | string) => screen.findByRole("dialog", { name }, { timeout: 5000 });
const operations = (calls: readonly Call[]) =>
  calls
    .filter((call) => call.command === "account_session_start")
    .map((call) => call.args?.operation as Record<string, unknown>);

async function manage(name: RegExp) {
  fireEvent.click(within(await card(name)).getByRole("button", { name: /Gerenciar/ }));
  return dialog(/Conta/);
}

describe("the status contract with the owner's exclusion", () => {
  it("given a report with excludedFromAuto, when parsed and read, then the flag is kept per account", () => {
    const report = statusReportSchema.parse(excluded);

    const readings = readAccounts(report, new Date("2026-01-10T12:00:10.000Z"));

    expect(Object.fromEntries(readings.map((reading) => [reading.id, reading.excludedFromAuto]))).toEqual({
      "work-a": false,
      "work-b": false,
      personal: true,
    });
  });

  it("given a report from an older cca without the field, when parsed and read, then no account is left out", () => {
    const report = statusReportSchema.parse(plain);

    const readings = readAccounts(report, new Date("2026-01-10T12:00:10.000Z"));

    expect(readings.every((reading) => !reading.excludedFromAuto)).toBe(true);
  });

  it("given a report where the field is not a boolean, when parsed, then it is rejected", () => {
    const broken = { ...excluded, accounts: [{ ...excluded.accounts[0], excludedFromAuto: "yes" }] };

    expect(statusReportSchema.safeParse(broken).success).toBe(false);
  });
});

describe("leaving an account out of automatic swaps (AC-52)", () => {
  it("given an account in use for automatic swaps, when managed, then the switch is on with the plain-language help", async () => {
    open("default");
    const managing = await manage(/Conta C/);

    const toggle = within(managing).getByRole("switch", { name: /^Usar esta conta nas trocas automáticas/ });

    expect((toggle as HTMLInputElement).checked).toBe(true);
    expect(within(managing).getByText(/a troca automática nunca a escolhe como destino/)).toBeTruthy();
  });

  it("given the switch on, when turned off, then the operation runs without asking to confirm and the card shows the badge", async () => {
    const { calls } = open("default");
    const managing = await manage(/Conta C/);

    fireEvent.click(
      within(managing).getByRole("switch", { name: /^Usar esta conta nas trocas automáticas/ }),
    );

    await waitFor(async () =>
      expect(within(await card(/Conta C/)).getByText("Fora das trocas automáticas")).toBeTruthy(),
    );
    expect(operations(calls)).toEqual([{ kind: "set-auto-swap", id: "conta-c", enabled: false }]);
    expect(calls.filter((call) => call.command === "account_session_decide")).toHaveLength(0);
    expect(
      (
        within(await dialog(/Conta/)).getByRole("switch", {
          name: /^Usar esta conta nas trocas automáticas/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
  });

  it("given an account left out, when the switch is turned on again, then the badge goes away", async () => {
    open("default");
    const managing = await manage(/Conta C/);
    const toggle = () =>
      within(managing).getByRole("switch", { name: /^Usar esta conta nas trocas automáticas/ });
    fireEvent.click(toggle());
    await within(await card(/Conta C/)).findByText("Fora das trocas automáticas");

    fireEvent.click(toggle());

    await waitFor(async () =>
      expect(within(await card(/Conta C/)).queryByText("Fora das trocas automáticas")).toBeNull(),
    );
  });

  it("given a cca without the automatic modes, when an account is managed, then the switch is absent and the rest stays", async () => {
    open("old");
    const managing = await manage(/Conta C/);

    expect(within(managing).queryByRole("switch")).toBeNull();
    expect(within(managing).getByRole("button", { name: "Renomear" })).toBeTruthy();
  });

  it("given the English interface, when an account is managed, then the switch and its help are in English", async () => {
    open("default", Locale.En);
    fireEvent.click(within(await card(/Conta C/)).getByRole("button", { name: /Manage/ }));
    const managing = await dialog(/Conta/);

    expect(
      within(managing).getByRole("switch", { name: /^Use this account in automatic swaps/ }),
    ).toBeTruthy();
    expect(within(managing).getByText(/never picks it as a destination/)).toBeTruthy();
  });
});
