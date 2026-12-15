// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import priorityNone from "../contracts/fixtures/priority-status-none.v1.json" with { type: "json" };
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { AccountsProvider, accountsExtension } from "../src/features/accounts";
import { createPriorityDeps } from "../src/features/priority";
import { AccountsView, PanelView } from "../src/features/status";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createCcaGateway } from "../src/platform/cca";
import { createPanelGateway } from "../src/platform/panel";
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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

interface Options {
  /** O estado do harness da prioridade: holding, relaying, waiting, default, old... */
  readonly state?: string;
  readonly locale?: Locale;
  readonly autoSwapOn?: boolean;
  /** O ajuste `wake.mode` que o cca informa; sem ele, o do fixture. */
  readonly wakeMode?: string;
  /** Troca o que o nativo responde a um comando. */
  readonly override?: (command: string, args: Record<string, unknown> | undefined) => unknown;
  readonly panel?: boolean;
}

function open(options: Options = {}) {
  const search = `?scenario=ok&fixture=states&step=0&delay=0&demo=autoswap&state=${options.state ?? "default"}`;
  const native = createFixtureInvoke(search);
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    if (command === "cca_read" && args?.reading === "settings-get" && options.autoSwapOn === false) {
      return { version: 1, settings: [{ key: "autoSwap", value: false, default: false, isDefault: true }] };
    }
    if (command === "cca_read" && args?.reading === "settings-get" && options.wakeMode !== undefined) {
      return {
        version: 1,
        settings: [
          { key: "autoSwap", value: true, default: true, isDefault: true },
          { key: "wake.mode", value: options.wakeMode, default: "notify", isDefault: false },
        ],
      };
    }
    const overridden = options.override?.(command, args);
    if (overridden !== undefined) {
      if (overridden instanceof Error) throw overridden;
      return overridden;
    }
    return native(command, args);
  };
  const locale = options.locale ?? Locale.PtBr;
  const gateway = createCcaGateway(invoke);
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => {} }));
  const priority = { ...createPriorityDeps(invoke), timeZone: "UTC" };
  render(
    <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale, priority }}>
      {options.panel === true ? (
        <PanelView
          gateway={gateway}
          panel={createPanelGateway(invoke)}
          locale={locale}
          timeZone="UTC"
          extension={{ Frame: accountsExtension.Frame, RowAction: accountsExtension.RowAction }}
        />
      ) : (
        <AccountsView
          gateway={gateway}
          startup={createStartupGateway(invoke)}
          locale={locale}
          timeZone="UTC"
          extension={accountsExtension}
        />
      )}
    </AccountsProvider>,
  );
  return { calls };
}

const card = (name: RegExp) => screen.findByRole("article", { name });
const dialog = (name: RegExp | string) => screen.findByRole("dialog", { name }, { timeout: 5000 });
const decisions = (calls: readonly Call[]) =>
  calls.filter((call) => call.command === "account_session_decide");
const operations = (calls: readonly Call[]) =>
  calls
    .filter((call) => call.command === "account_session_start")
    .map((call) => call.args?.operation as Record<string, unknown>);

async function priorityButton(account: RegExp) {
  const button = await within(await card(account)).findByRole("button", { name: /Priorizar esta conta/ });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  return button as HTMLButtonElement;
}

async function openDialog(account = /Conta C/) {
  fireEvent.click(await priorityButton(account));
  return dialog(/Priorizar esta conta por/);
}

const hoursField = (box: HTMLElement) => within(box).getByLabelText("Horas") as HTMLInputElement;
const minutesField = (box: HTMLElement) => within(box).getByLabelText("Minutos") as HTMLInputElement;

function typeDuration(box: HTMLElement, hours: string, minutes: string) {
  fireEvent.change(hoursField(box), { target: { value: hours } });
  fireEvent.change(minutesField(box), { target: { value: minutes } });
}

describe("the Prioritize button and its dialog (AC-47)", () => {
  it("given an account card, when the dialog opens, then it starts at 05:00 with the end time in the person's time zone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-15T14:02:00Z") });
    open();

    const box = await openDialog();

    expect(hoursField(box).value).toBe("05");
    expect(minutesField(box).value).toBe("00");
    expect(within(box).getByText("Termina às 19:02 de hoje.")).toBeTruthy();
    expect(within(box).getByText(/O limite de troca automática não vale para ela/)).toBeTruthy();
  });

  it("given the dialog, when a shortcut is chosen, then the fields and the end time follow", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-15T14:02:00Z") });
    open();
    const box = await openDialog();

    fireEvent.click(within(box).getByRole("button", { name: "10 h" }));
    expect(hoursField(box).value).toBe("10");
    expect(within(box).getByText("Termina às 00:02 de amanhã.")).toBeTruthy();

    fireEvent.click(within(box).getByRole("button", { name: "24 h" }));
    expect(hoursField(box).value).toBe("24");
    expect(within(box).getByText("Termina às 14:02 de amanhã.")).toBeTruthy();

    fireEvent.click(within(box).getByRole("button", { name: "5 h" }));
    expect(hoursField(box).value).toBe("05");
  });

  it.each([
    ["00", "14", /A prioridade mais curta é de 00:15/],
    ["72", "01", /A prioridade mais longa é de 72:00/],
    ["", "30", /Use horas e minutos inteiros/],
    ["03", "75", /Os minutos vão de 00 a 59/],
    ["ab", "00", /Use horas e minutos inteiros/],
  ])(
    "given %s:%s, when typed, then the field says what is wrong and Activate stays off",
    async (h, m, message) => {
      open();
      const box = await openDialog();

      typeDuration(box, h, m);

      expect(within(box).getByText(message)).toBeTruthy();
      expect((within(box).getByRole("button", { name: "Ativar" }) as HTMLButtonElement).disabled).toBe(true);
      expect(within(box).queryByText(/^Termina/)).toBeNull();
    },
  );

  it.each([
    ["00", "15"],
    ["72", "00"],
    ["1", "5"],
  ])("given the bound %s:%s, when typed, then it is accepted", async (h, m) => {
    open();
    const box = await openDialog();

    typeDuration(box, h, m);

    expect((within(box).getByRole("button", { name: "Ativar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("given automatic swap is off, when the cards show, then Prioritize is disabled with the plain hint", async () => {
    open({ autoSwapOn: false });

    const button = await within(await card(/Conta C/)).findByRole("button", { name: /Priorizar esta conta/ });

    await waitFor(() => expect(button.getAttribute("aria-describedby")).not.toBeNull());
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(
      within(await card(/Conta C/)).getByText("Ligue a troca automática para priorizar uma conta."),
    ).toBeTruthy();
  });

  it("given a cca without the priority function, when the cards show, then there is no button, only the update hint (AC-53)", async () => {
    open({ state: "old" });

    expect(await screen.findByText("Atualize o cca para priorizar uma conta.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Priorizar/ })).toBeNull();
    // O resto da tela não muda: trocar de conta e gerenciar continuam onde estavam.
    expect(within(await card(/Conta C/)).getByRole("button", { name: /Usar esta conta/ })).toBeTruthy();
    expect(within(await card(/Conta C/)).getByRole("button", { name: /Gerenciar/ })).toBeTruthy();
  });

  it("given a screen without priority wiring, when the cards show, then nothing about priority appears (AC-53)", async () => {
    const native = createFixtureInvoke("?scenario=ok&fixture=states&step=0&delay=0");
    const gateway = createCcaGateway(native);
    const accounts = createAccountGateway(native, () => ({ onmessage: () => {} }));
    render(
      <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale: Locale.PtBr }}>
        <AccountsView
          gateway={gateway}
          startup={createStartupGateway(native)}
          locale={Locale.PtBr}
          extension={accountsExtension}
        />
      </AccountsProvider>,
    );

    await card(/Conta C/);

    expect(screen.queryByRole("button", { name: /Priorizar/ })).toBeNull();
    expect(screen.queryByText(/atualize o cca para priorizar/i)).toBeNull();
  });
});

describe("confirming a priority (AC-48)", () => {
  it("given the dialog, when Activate is chosen, then the confirmation lists the four points and nothing has run yet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-15T14:02:00Z") });
    const { calls } = open();
    const box = await openDialog();

    fireEvent.click(within(box).getByRole("button", { name: "Ativar" }));
    const asking = await dialog("Priorizar Conta C por 05:00?");

    expect(within(asking).getByText(/Início agora, às 14:02. Termina às 19:02 de hoje./)).toBeTruthy();
    const points = within(asking)
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(points).toHaveLength(4);
    expect(points[0]).toBe("O cca troca para Conta C agora.");
    expect(points[1]).toMatch(/Conta C fica em uso até a janela de 5 h esgotar ou a semana acabar/);
    expect(points[2]).toMatch(/a prioridade volta quando a janela reabrir/);
    expect(points[3]).toMatch(/Termina no prazo, ou antes se a semana acabar ou o login vencer/);
    expect(decisions(calls)).toHaveLength(0);
    expect(screen.queryByText(/Prioridade · Mantendo/)).toBeNull();
  });

  it("given the confirmation, when the person cancels, then nothing is activated and no banner appears", async () => {
    const { calls } = open();
    fireEvent.click(within(await openDialog()).getByRole("button", { name: "Ativar" }));
    const asking = await dialog("Priorizar Conta C por 05:00?");

    fireEvent.click(within(asking).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(decisions(calls)).toHaveLength(1));
    expect(decisions(calls)[0]?.args?.approve).toBe(false);
    expect(screen.queryByText(/Prioridade · /)).toBeNull();
  });

  it("given the confirmation, when the person confirms, then the operation carries the account and minutes and the banner appears", async () => {
    const { calls } = open();
    fireEvent.click(within(await openDialog()).getByRole("button", { name: "Ativar" }));
    const asking = await dialog("Priorizar Conta C por 05:00?");

    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    expect(await screen.findByText(/Prioridade · Mantendo/)).toBeTruthy();
    expect(operations(calls)).toContainEqual({
      kind: "priority-start",
      id: "conta-c",
      minutes: 300,
      stopAtPercent: null,
    });
    expect(decisions(calls)[0]?.args?.approve).toBe(true);
  });

  it.each([
    ["resume", true],
    ["notify", false],
    ["off", false],
  ])(
    "given wake.mode %s, when the dialog opens, then the resume sentence under the 99 switch shows only if sessions are resumed: %s",
    async (wakeMode, shown) => {
      open({ wakeMode });
      const box = await openDialog();

      const hint = within(box).getByText(/a prioridade solta a conta aos 99% da janela de 5 h/);
      await waitFor(() => expect(hint.textContent?.includes("o cca a retoma na conta seguinte")).toBe(shown));
      expect(
        within(box).getByRole("switch", {
          name: /^Parar ao chegar a 99% para reduzir o risco de derrubar sessões em andamento/,
        }),
      ).toBeTruthy();
    },
  );

  it("given the stop-at-99 option, when it is on, then the confirmation says so and the operation carries 99", async () => {
    const { calls } = open();
    const box = await openDialog();
    fireEvent.click(within(box).getByRole("switch", { name: /Parar ao chegar a 99%/ }));

    fireEvent.click(within(box).getByRole("button", { name: "Ativar" }));
    const asking = await dialog("Priorizar Conta C por 05:00?");

    expect(within(asking).getByText(/até a janela de 5 h chegar a 99% ou a semana acabar/)).toBeTruthy();
    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));
    await screen.findByText(/Prioridade · Mantendo/);
    expect(operations(calls)[0]).toMatchObject({ kind: "priority-start", stopAtPercent: 99 });
  });

  it("given a priority already running, when another is activated, then the confirmation says it replaces the first, naming it", async () => {
    open({ state: "holding" });
    fireEvent.click(within(await openDialog(/Conta C/)).getByRole("button", { name: "Ativar" }));

    const asking = await dialog("Priorizar Conta C por 05:00?");

    expect(
      within(asking).getByText(/Isto substitui a prioridade de Conta B \(restam 0[34]:\d\d\)/),
    ).toBeTruthy();
  });

  it("given a refusal because automatic swap is off in cca, when it comes back, then the person is told to turn it on", async () => {
    const { calls } = open({
      override: (command, args) => {
        const operation = args?.operation as { kind?: string } | undefined;
        if (command === "account_session_start" && operation?.kind === "priority-start") {
          return { status: "failed", ccaCode: "not-authorized", reason: null, message: null };
        }
        return undefined;
      },
    });
    fireEvent.click(within(await openDialog()).getByRole("button", { name: "Ativar" }));

    expect(await screen.findByText(/Ligue a troca automática primeiro/)).toBeTruthy();
    expect(decisions(calls)).toHaveLength(0);
  });
});

describe("the priority banner and the card mark (AC-49)", () => {
  it("given a priority holding, when the screen shows, then the banner has time, window and week and the card carries the mark", async () => {
    open({ state: "holding" });

    const banner = await screen.findByRole("region", { name: "Prioridade" });

    expect(within(banner).getByText(/Prioridade · Mantendo/)).toBeTruthy();
    expect(
      within(banner).getByText(/Conta B em uso · restam 0[34]:\d\d · termina às (\S+, )?\d\d:\d\d/),
    ).toBeTruthy();
    expect(
      within(banner).getByText(
        /5 h: \d+% · Semana: \d+% · o limite de troca automática não vale durante a prioridade/,
      ),
    ).toBeTruthy();
    expect(within(await card(/Conta B/)).getByText("Prioridade")).toBeTruthy();
    expect(within(await card(/Conta C/)).queryByText("Prioridade")).toBeNull();
  });

  it("given a priority relaying, when the banner shows, then it says who is in use, when the window reopens, the time left and the week hint", async () => {
    open({ state: "relaying" });

    const banner = await screen.findByRole("region", { name: "Prioridade" });

    expect(within(banner).getByText(/Prioridade · Em outra conta/)).toBeTruthy();
    expect(
      within(banner).getByText(
        /A janela de 5 h de Conta B está esgotada até \d\d:\d\d · em uso: Conta A, pela troca automática/,
      ),
    ).toBeTruthy();
    expect(
      within(banner).getByText(
        /A prioridade volta para Conta B quando a janela reabrir. Restam 0[12]:\d\d de prazo./,
      ),
    ).toBeTruthy();
    expect(
      within(banner).getByText(
        /A semana de Conta D expira em \d+ (h|min) e sobram 40%: a troca automática a usa primeiro./,
      ),
    ).toBeTruthy();
  });

  it("given a priority waiting, when the banner shows, then it explains the folder rule in plain words and has no raw text from cca", async () => {
    open({ state: "waiting" });

    const banner = await screen.findByRole("region", { name: "Prioridade" });

    expect(within(banner).getByText(/Prioridade · Aguardando/)).toBeTruthy();
    expect(
      within(banner).getByText(
        /A prioridade de Conta B espera: a política de pastas não permite Conta B onde há uma sessão aberta./,
      ),
    ).toBeTruthy();
    expect(within(banner).getByText("A política de pastas vale mais que a prioridade.")).toBeTruthy();
    expect(banner.textContent).not.toMatch(/session is open|folder that/);
  });

  it("given a running priority, when Extend is chosen, then +60 minutes is requested without any confirmation", async () => {
    const { calls } = open({ state: "holding" });
    const banner = await screen.findByRole("region", { name: "Prioridade" });

    fireEvent.click(within(banner).getByRole("button", { name: "Estender +1 h" }));

    await waitFor(() => expect(operations(calls)).toContainEqual({ kind: "priority-extend", minutes: 60 }));
    expect(decisions(calls)).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("given a running priority, when End is chosen, then it stops with no confirmation, the banner leaves and the reason is shown", async () => {
    const { calls } = open({ state: "holding" });
    const banner = await screen.findByRole("region", { name: "Prioridade" });

    fireEvent.click(within(banner).getByRole("button", { name: "Encerrar" }));

    await waitFor(() => expect(operations(calls)).toContainEqual({ kind: "priority-stop" }));
    expect(decisions(calls)).toHaveLength(0);
    expect(await screen.findByText("A prioridade de Conta B foi encerrada por você.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Prioridade" })).toBeNull();
  });

  it("given the details, when opened from the banner, then the countdown goes down every second on the local clock", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-15T14:02:15Z") });
    open({ state: "holding" });
    const banner = await screen.findByRole("region", { name: "Prioridade" });

    fireEvent.click(within(banner).getByRole("button", { name: "Detalhes" }));
    const details = await dialog(/Prioridade de Conta B/);
    const timer = within(details).getByRole("timer");
    const first = timer.textContent ?? "";
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(first).toMatch(/^0[34]:\d\d:\d\d$/);
    expect(timer.textContent).not.toBe(first);
    expect(within(details).getByText("Se a 5 h esgotar")).toBeTruthy();
    expect(within(details).getByRole("button", { name: "Estender +1 h" })).toBeTruthy();
    expect(within(details).getByRole("button", { name: "Encerrar" })).toBeTruthy();
  });

  it("given 14 minutes left, when the banner shows, then it has the warning tone, and with 16 minutes it does not", async () => {
    const soon = (minutes: number) => ({
      version: 1,
      active: true,
      priority: {
        accountId: "conta-b",
        label: "Conta B",
        startedAt: new Date().toISOString(),
        until: new Date(Date.now() + minutes * 60_000).toISOString(),
        remainingSeconds: minutes * 60,
        stopAtPercent: 100,
        phase: "holding",
        phaseSince: new Date().toISOString(),
        waiting: null,
        relayingTo: null,
        returnAt: null,
        origin: "app",
      },
      lastEnd: null,
      expiringElsewhere: null,
    });
    const run = (minutes: number) =>
      open({
        state: "default",
        override: (command, args) =>
          command === "cca_read" && args?.reading === "priority-status" ? soon(minutes) : undefined,
      });

    run(14);
    const warning = (await screen.findByRole("region", { name: "Prioridade" })).querySelector(".ui-banner");
    expect(warning?.className).toContain("ui-banner--warning");
    cleanup();

    run(16);
    const calm = (await screen.findByRole("region", { name: "Prioridade" })).querySelector(".ui-banner");
    expect(calm?.className).not.toContain("ui-banner--warning");
  });
});

describe("a manual swap while a priority runs (AC-50)", () => {
  it("given a running priority, when Use is chosen on another account, then the confirmation says it ends the priority and for how long it had left", async () => {
    const { calls } = open({ state: "holding" });
    await screen.findByRole("region", { name: "Prioridade" });
    const use = await within(await card(/Conta C/)).findByRole("button", { name: /Usar esta conta/ });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(use);
    const asking = await dialog("Trocar de conta?");

    expect(
      within(asking).getByText(/Isto encerra a prioridade de Conta B \(restam 0[34]:\d\d\)/),
    ).toBeTruthy();
    expect(decisions(calls)).toHaveLength(0);
  });

  it("given no priority, when Use is chosen, then the confirmation has no such sentence", async () => {
    open({ state: "default" });
    const use = await within(await card(/Conta C/)).findByRole("button", { name: /Usar esta conta/ });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(use);
    const asking = await dialog("Trocar de conta?");

    expect(within(asking).queryByText(/Isto encerra a prioridade/)).toBeNull();
  });

  it("given the swap is confirmed and cca ended the priority, when the next reading comes, then the banner is gone", async () => {
    let swapped = false;
    open({
      state: "holding",
      override: (command, args) => {
        if (command === "account_session_decide" && args?.approve === true) swapped = true;
        if (swapped && command === "cca_read" && args?.reading === "priority-status") {
          return {
            ...priorityNone,
            lastEnd: { accountId: "conta-b", at: new Date().toISOString(), reason: "manual-swap" },
          };
        }
        return undefined;
      },
    });
    await screen.findByRole("region", { name: "Prioridade" });
    const use = await within(await card(/Conta C/)).findByRole("button", { name: /Usar esta conta/ });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(use);

    fireEvent.click(within(await dialog("Trocar de conta?")).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(screen.queryByRole("region", { name: "Prioridade" })).toBeNull());
    expect(
      await screen.findByText("A prioridade de Conta B terminou porque você trocou de conta."),
    ).toBeTruthy();
  });
});

describe("the tray popup (AC-51)", () => {
  it("given a running priority, when the tray shows, then the prioritized account has a mark with the countdown and there is a status line", async () => {
    open({ state: "holding", panel: true });

    const list = await screen.findByRole("region", { name: "Todas as contas" });
    const rowB = within(list).getByText("Conta B").closest("li") as HTMLElement;

    const mark = await within(rowB).findByRole("button", {
      name: /Prioridade de Conta B: restam 0[34]:\d\d/,
    });
    expect(mark.textContent).toMatch(/Prioridade0[34]:\d\d/);
    expect(within(list).getAllByRole("button", { name: /Prioridade de/ })).toHaveLength(1);
    expect(await screen.findByText(/Prioridade: Conta B · Mantendo · restam 0[34]:\d\d/)).toBeTruthy();
  });

  it("given the tray mark, when it is pressed, then the details of the priority open", async () => {
    open({ state: "relaying", panel: true });

    fireEvent.click(await screen.findByRole("button", { name: /Prioridade de Conta B/ }));

    const details = await dialog(/Prioridade de Conta B/);
    expect(within(details).getByText("Em outra conta")).toBeTruthy();
  });

  it("given no priority, when the tray shows, then it has no marks and no priority line", async () => {
    open({ state: "default", panel: true });
    await screen.findByRole("region", { name: "Todas as contas" });

    expect(screen.queryByRole("button", { name: /Prioridade/ })).toBeNull();
    expect(screen.queryByText(/Prioridade:/)).toBeNull();
  });
});

describe("the notice of the last end", () => {
  const ended = (reason: string, at: string) => ({
    ...priorityNone,
    lastEnd: { accountId: "conta-b", at, reason },
  });

  it.each([
    ["cancelled", "A prioridade de Conta B foi encerrada por você."],
    ["expired", "A prioridade de Conta B terminou: o prazo acabou."],
    ["week-exhausted", "A prioridade de Conta B terminou porque a semana dela acabou."],
    [
      "login-invalid",
      "A prioridade de Conta B terminou porque o login da conta não vale mais. Entre de novo nela.",
    ],
    ["replaced", "A prioridade de Conta B foi substituída por outra."],
    ["manual-swap", "A prioridade de Conta B terminou porque você trocou de conta."],
    ["account-removed", "A prioridade de Conta B terminou porque a conta foi removida."],
    ["something-new", "A prioridade de Conta B terminou."],
  ])(
    "given the end reason %s, when the screen shows, then it is said in plain words, once dismissible",
    async (reason, text) => {
      window.localStorage.clear();
      open({
        override: (command, args) =>
          command === "cca_read" && args?.reading === "priority-status"
            ? ended(reason, new Date(Date.now() - 3_600_000).toISOString())
            : undefined,
      });

      expect(await screen.findByText(text)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));
      await waitFor(() => expect(screen.queryByText(text)).toBeNull());
    },
  );

  it("given an old end, when the screen shows, then no notice appears", async () => {
    window.localStorage.clear();
    open({
      override: (command, args) =>
        command === "cca_read" && args?.reading === "priority-status"
          ? ended("expired", new Date(Date.now() - 3 * 86_400_000).toISOString())
          : undefined,
    });
    await card(/Conta C/);
    await waitFor(() => expect(screen.getAllByRole("article").length).toBeGreaterThan(0));

    expect(screen.queryByText(/A prioridade de Conta B terminou/)).toBeNull();
  });

  it("given the English locale, when a priority runs, then the texts are in English", async () => {
    open({ state: "relaying", locale: Locale.En });

    const banner = await screen.findByRole("region", { name: "Priority" });

    expect(within(banner).getByText(/Priority · On another account/)).toBeTruthy();
    expect(
      within(banner).getByText(/The priority comes back to Conta B when the window reopens/),
    ).toBeTruthy();
    expect(
      within(await card(/Conta C/)).getByRole("button", { name: /Prioritize this account/ }),
    ).toBeTruthy();
  });
});
