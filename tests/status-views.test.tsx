// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { measuredAgain, SampleVariant, sampleReport } from "../src/dev/statusSample";
import { AccountsView, PanelView } from "../src/features/status";
import { POLL_INTERVAL_MS } from "../src/features/status/useStatusReport";
import { Locale } from "../src/i18n";
import { createCcaGateway } from "../src/platform/cca";
import { createPanelGateway } from "../src/platform/panel";
import { createStartupGateway } from "../src/platform/startup";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Lado nativo de teste: responde com o formato do contrato; guarda o que foi pedido. */
function fakeNative(options: { variant?: SampleVariant; liveDelayMs?: number } = {}) {
  const calls: { command: string; args: Record<string, unknown> | undefined }[] = [];
  let report = sampleReport(new Date(), options.variant ?? SampleVariant.States);
  let startup = false;
  let pendingLive: (() => void) | null = null;
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    switch (command) {
      case "cca_status":
        if (args?.live === true) {
          if (options.liveDelayMs === undefined) {
            await new Promise<void>((resolve) => {
              pendingLive = resolve;
            });
          }
          report = measuredAgain(report, new Date());
        }
        return report;
      case "startup_status":
        return startup;
      case "startup_set":
        startup = args?.enabled === true;
        return startup;
      case "panel_open_main":
        return true;
      default:
        throw new Error("unexpected command");
    }
  };
  return {
    invoke,
    calls,
    finishLive: () => pendingLive?.(),
    statusCalls: () => calls.filter((c) => c.command === "cca_status"),
  };
}

function accountsView(native: ReturnType<typeof fakeNative>, locale: Locale = Locale.PtBr) {
  return createElement(AccountsView, {
    gateway: createCcaGateway(native.invoke),
    startup: createStartupGateway(native.invoke),
    locale,
    timeZone: "UTC",
  });
}

describe("accounts screen (AC-01, AC-02)", () => {
  it("given five accounts, when the screen opens, then every one shows name, class, percentages and renewal, and the active one is marked by text", async () => {
    render(accountsView(fakeNative()));

    const active = await screen.findByRole("article", { name: /Conta A/ });
    expect(within(active).getByText("Em uso")).toBeDefined();
    expect(within(active).getByText("Trabalho")).toBeDefined();
    expect(within(active).getByRole("meter", { name: "Conta A, 5 horas" }).getAttribute("value")).toBe("42");
    expect(within(active).getByRole("meter", { name: "Conta A, Semana" }).getAttribute("value")).toBe("18.5");
    expect(within(active).getAllByText(/^Renova /)).toHaveLength(2);
    expect(screen.getAllByRole("article")).toHaveLength(5);
    expect(screen.getAllByText("Em uso")).toHaveLength(1);
  });

  it("given a single account, when the screen opens, then it works with N equal to one", async () => {
    render(accountsView(fakeNative({ variant: SampleVariant.Single })));

    expect(await screen.findByRole("article", { name: /Conta A/ })).toBeDefined();
    expect(screen.getByText(/^1 conta/)).toBeDefined();
  });

  it("given a blocked account, when shown, then it says until when and what to do, keeping its real numbers", async () => {
    render(accountsView(fakeNative()));

    const blocked = await screen.findByRole("article", { name: /Conta B/ });
    expect(within(blocked).getAllByText("Bloqueada").length).toBeGreaterThan(0);
    expect(within(blocked).getByText(/^Bloqueada até /)).toBeDefined();
    expect(within(blocked).getByText(/Espere a renovação ou use outra conta/)).toBeDefined();
    expect(within(blocked).getByRole("meter", { name: "Conta B, 5 horas" }).getAttribute("value")).toBe(
      "100",
    );
  });

  it.each([
    ["Conta C", "Sem medida", /Use Medir agora/],
    ["Conta D", "Sem login", /Entre nela de novo/],
    ["Conta E", "Outra identidade", /usuário diferente do cadastrado/],
  ])(
    "given %s in state %s, when shown, then it explains what to do and has no numbers",
    async (name, badge, help) => {
      render(accountsView(fakeNative()));

      const card = await screen.findByRole("article", { name: new RegExp(name) });
      expect(within(card).getByText(badge)).toBeDefined();
      expect(within(card).getByText(help)).toBeDefined();
      expect(within(card).queryByRole("meter")).toBeNull();
      expect(card.textContent).not.toMatch(/\d+%/);
    },
  );

  it("given no accounts, when the screen opens, then it shows an empty state and no numbers", async () => {
    render(accountsView(fakeNative({ variant: SampleVariant.Empty })));

    expect(await screen.findByText("Nenhuma conta ainda")).toBeDefined();
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("given cca is not installed, when the screen opens, then the error says so in product words and offers a retry", async () => {
    const invoke = async () => {
      throw { code: "cca-not-installed", detail: null, ccaCode: null };
    };
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.En,
      }),
    );

    expect(await screen.findByText("Could not read your accounts")).toBeDefined();
    expect(screen.getByText(/The cca tool was not found/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  });
});

describe("measure now (AC-03)", () => {
  it("given a measure older than five minutes, when shown, then the age appears", async () => {
    render(accountsView(fakeNative()));

    const blocked = await screen.findByRole("article", { name: /Conta B/ });
    expect(within(blocked).getByText(/Medido há 12 min/)).toBeDefined();
    const fresh = screen.getByRole("article", { name: /Conta A/ });
    expect(within(fresh).queryByText(/Medido há/)).toBeNull();
  });

  it("given the button is pressed, when the live read is slow, then progress shows, the screen stays usable and the numbers refresh at the end", async () => {
    const native = fakeNative();
    render(accountsView(native));
    await screen.findByRole("article", { name: /Conta B/ });

    fireEvent.click(screen.getByRole("button", { name: "Medir agora" }));

    const busy = await screen.findByRole("button", { name: "Medindo..." });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText(/Lendo o uso atual de cada conta/)).toBeDefined();
    expect(screen.getByRole("article", { name: /Conta A/ })).toBeDefined();
    fireEvent.click(busy);
    expect(native.statusCalls().filter((c) => c.args?.live === true)).toHaveLength(1);

    await act(async () => {
      native.finishLive();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Medir agora" })).toBeDefined());
    const blocked = screen.getByRole("article", { name: /Conta B/ });
    expect(within(blocked).queryByText(/Medido há/)).toBeNull();
  });

  it("given the button is pressed, when the app asks cca, then it only reads status and never switches accounts", async () => {
    const native = fakeNative({ liveDelayMs: 0 });
    render(accountsView(native));
    await screen.findByRole("article", { name: /Conta A/ });

    fireEvent.click(screen.getByRole("button", { name: "Medir agora" }));
    await waitFor(() => expect(native.statusCalls().some((c) => c.args?.live === true)).toBe(true));

    const commands = new Set(native.calls.map((c) => c.command));
    expect([...commands].sort()).toEqual(["cca_status", "startup_status"]);
    expect(screen.queryByRole("button", { name: /trocar|usar esta conta|switch/i })).toBeNull();
  });

  it("given the live read fails, when it ends, then the old numbers stay and a warning says to try again", async () => {
    let live = false;
    const report = sampleReport(new Date());
    const invoke = async (command: string, args?: Record<string, unknown>) => {
      if (command === "startup_status") return false;
      if (args?.live === true) {
        live = true;
        throw { code: "timed-out", detail: null, ccaCode: null };
      }
      return report;
    };
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.PtBr,
      }),
    );
    await screen.findByRole("article", { name: /Conta A/ });

    fireEvent.click(screen.getByRole("button", { name: "Medir agora" }));

    expect(await screen.findByText("Não foi possível medir agora")).toBeDefined();
    expect(live).toBe(true);
    expect(screen.getByRole("article", { name: /Conta A/ })).toBeDefined();
    expect(screen.getByRole("meter", { name: "Conta A, 5 horas" })).toBeDefined();
  });
});

describe("periodic refresh", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  });

  async function advance(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  it("given the panel stays visible, when a minute passes, then the cache is read again, never live", async () => {
    const native = fakeNative();
    render(accountsView(native));
    await advance(10);
    expect(native.statusCalls()).toHaveLength(1);

    await advance(POLL_INTERVAL_MS);
    await advance(POLL_INTERVAL_MS);

    expect(native.statusCalls()).toHaveLength(3);
    expect(native.statusCalls().every((c) => c.args?.live === false)).toBe(true);
  });

  it("given the window is hidden, when the minute passes, then nothing is read until it shows again", async () => {
    const native = fakeNative();
    render(accountsView(native));
    await advance(10);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

    await advance(POLL_INTERVAL_MS * 3);
    expect(native.statusCalls()).toHaveLength(1);

    visibility.mockReturnValue("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(native.statusCalls()).toHaveLength(2);
    visibility.mockRestore();
  });

  it("given reads keep failing, when time passes, then it backs off instead of hammering cca", async () => {
    let reads = 0;
    const invoke = async (command: string) => {
      if (command === "startup_status") return false;
      reads += 1;
      throw { code: "command-failed", detail: null, ccaCode: null };
    };
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.En,
      }),
    );

    await advance(10 * POLL_INTERVAL_MS);

    expect(reads).toBeLessThan(6);
  });

  it("given the screen closes, when time passes, then the refresh stops", async () => {
    const native = fakeNative();
    const view = render(accountsView(native));
    await advance(10);
    view.unmount();

    await advance(POLL_INTERVAL_MS * 3);

    expect(native.statusCalls()).toHaveLength(1);
  });
});

describe("startup option (AC-05)", () => {
  it("given the option is off, when turned on, then the switch shows what the system confirmed", async () => {
    const native = fakeNative();
    render(accountsView(native));
    const toggle = await screen.findByRole("switch", { name: /Abrir ao iniciar o computador/ });
    await waitFor(() => expect((toggle as HTMLInputElement).disabled).toBe(false));
    expect((toggle as HTMLInputElement).checked).toBe(false);

    fireEvent.click(toggle);

    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(true));
    expect(native.calls).toContainEqual({ command: "startup_set", args: { enabled: true } });

    fireEvent.click(toggle);
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(false));
    expect(native.calls).toContainEqual({ command: "startup_set", args: { enabled: false } });
  });

  it("given the system refuses, when turned on, then the switch stays off and a warning says nothing changed", async () => {
    const invoke = async (command: string) => {
      if (command === "startup_status") return false;
      if (command === "startup_set") throw "startup-unavailable";
      return sampleReport(new Date());
    };
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.PtBr,
      }),
    );
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect((toggle as HTMLInputElement).disabled).toBe(false));

    fireEvent.click(toggle);

    expect(await screen.findByText(/Nada foi alterado/)).toBeDefined();
    expect((toggle as HTMLInputElement).checked).toBe(false);
  });
});

describe("compact panel (AC-04)", () => {
  function panelView(native: ReturnType<typeof fakeNative>) {
    return createElement(PanelView, {
      gateway: createCcaGateway(native.invoke),
      panel: createPanelGateway(native.invoke),
      locale: Locale.En,
      timeZone: "UTC",
    });
  }

  it("given accounts, when the panel opens, then it shows the active one and the usage of all of them", async () => {
    render(panelView(fakeNative()));

    const active = await screen.findByRole("region", { name: "Account in use" });
    expect(within(active).getByText("Conta A")).toBeDefined();
    expect(within(active).getByText("In use")).toBeDefined();
    expect(within(active).getByRole("meter", { name: "5 hours" }).getAttribute("value")).toBe("42");
    const all = screen.getByRole("region", { name: "All accounts" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(5);
    expect(within(all).getByText("100%")).toBeDefined();
    expect(within(all).getByText("Different identity")).toBeDefined();
    expect(within(all).getByText("Signed out")).toBeDefined();
  });

  it("given the panel, when the full window button is used, then the native side is asked to open it", async () => {
    const native = fakeNative();
    render(panelView(native));

    fireEvent.click(await screen.findByRole("button", { name: "Open the full window" }));

    await waitFor(() => expect(native.calls.map((c) => c.command)).toContain("panel_open_main"));
  });

  it("given the window cannot open, when asked, then the panel says so", async () => {
    const invoke = async (command: string) => {
      if (command === "panel_open_main") return false;
      return sampleReport(new Date());
    };
    render(
      createElement(PanelView, {
        gateway: createCcaGateway(invoke),
        panel: createPanelGateway(invoke),
        locale: Locale.En,
      }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Open the full window" }));

    expect(await screen.findByText("Could not open the window.")).toBeDefined();
  });

  it("given the panel, when measure now is pressed, then it shows progress and reads live once", async () => {
    const native = fakeNative();
    render(panelView(native));
    await screen.findByRole("region", { name: "Account in use" });

    fireEvent.click(screen.getByRole("button", { name: "Measure now" }));

    expect(await screen.findByRole("status", { name: "Measuring..." })).toBeDefined();
    expect(native.statusCalls().filter((c) => c.args?.live === true)).toHaveLength(1);
    await act(async () => {
      native.finishLive();
    });
    await waitFor(() => expect(screen.queryByRole("status", { name: "Measuring..." })).toBeNull());
  });
});
