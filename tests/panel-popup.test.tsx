// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { AccountsProvider, accountsExtension } from "../src/features/accounts";
import { PanelView } from "../src/features/status";
import { naturalHeight } from "../src/features/status/panelFit";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createCcaGateway } from "../src/platform/cca";
import { createPanelGateway } from "../src/platform/panel";

type Call = { command: string; args: Record<string, unknown> | undefined };

const statusCss = readFileSync("src/features/status/status.css", "utf8");
const tokensCss = readFileSync("src/ui/tokens.css", "utf8");
const panelRs = readFileSync("src-tauri/src/features/panel.rs", "utf8");
const tauriConf = readFileSync("src-tauri/tauri.conf.json", "utf8");

/** Corpo da primeira regra cujo seletor é exatamente `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&");
  const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css);
  if (match === null) throw new Error(`rule not found: ${selector}`);
  return match[1] ?? "";
}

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openPanel(options: { fixture?: string; withActions?: boolean } = {}) {
  const native = createFixtureInvoke(`?fixture=${options.fixture ?? "states"}&scenario=ok&step=0&delay=0`);
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    return native(command, args);
  };
  const gateway = createCcaGateway(invoke);
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => {} }));
  const panel = (
    <PanelView
      gateway={gateway}
      panel={createPanelGateway(invoke)}
      locale={Locale.PtBr}
      timeZone="UTC"
      {...(options.withActions === false
        ? {}
        : { extension: { Frame: accountsExtension.Frame, RowAction: accountsExtension.RowAction } })}
    />
  );
  render(
    <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale: Locale.PtBr }}>
      {panel}
    </AccountsProvider>,
  );
  return { calls };
}

const rows = async () =>
  within(await screen.findByRole("region", { name: "Todas as contas" })).getAllByRole("listitem");
const startedOperations = (calls: readonly Call[]) =>
  calls.filter((call) => call.command === "account_session_start");

describe("tray popup rounded corners (AC-35)", () => {
  it("given the popup window, when it is created, then it is transparent and undecorated with the system shadow", () => {
    expect(panelRs).toMatch(/\.decorations\(false\)/);
    expect(panelRs).toMatch(/\.transparent\(true\)/);
    expect(panelRs).toMatch(/\.shadow\(true\)/);
  });

  it("given macOS, when the app is built, then the private API that allows a transparent window is on in config and crate", () => {
    expect(tauriConf).toMatch(/"macOSPrivateApi":\s*true/);
    expect(readFileSync("src-tauri/Cargo.toml", "utf8")).toMatch(/"macos-private-api"/);
  });

  it("given the popup page, when it draws, then the page is transparent and the container has the rounded corner", () => {
    expect(rule(statusCss, 'html[data-surface="panel"],\nhtml[data-surface="panel"] body')).toMatch(
      /background:\s*transparent/,
    );
    const panel = rule(statusCss, ".panel");
    expect(panel).toMatch(/border-radius:\s*var\(--panel-radius\)/);
    expect(panel).toMatch(/overflow:\s*hidden/);
    expect(
      Number.parseInt(/--panel-radius:\s*(\d+)px/.exec(tokensCss)?.[1] ?? "0", 10),
    ).toBeGreaterThanOrEqual(12);
  });
});

describe("tray popup height (AC-36)", () => {
  it("given the parts of the popup, when the natural height is summed, then it rounds up so no 1 px scrollbar appears", () => {
    expect(naturalHeight({ head: 50.4, content: 300.2, foot: 64, bodyPadding: 20, border: 2 })).toBe(437);
  });

  it("given the popup layout, when the window is smaller than the content, then only the body scrolls and head and foot stay", () => {
    expect(rule(statusCss, ".panel")).toMatch(/grid-template-rows:\s*auto\s+minmax\(0,\s*1fr\)\s+auto/);
    expect(rule(statusCss, ".panel__body")).toMatch(/overflow:\s*hidden auto/);
    expect(rule(statusCss, ".panel__body")).toMatch(/min-height:\s*0/);
  });

  describe("measuring", () => {
    let observers: { callback: () => void; watched: Element[] }[];
    let heights: { head: number; content: number; foot: number };

    beforeEach(() => {
      observers = [];
      heights = { head: 50, content: 300, foot: 60 };
      vi.stubGlobal(
        "ResizeObserver",
        class {
          readonly entry: { callback: () => void; watched: Element[] };
          constructor(callback: () => void) {
            this.entry = { callback, watched: [] };
            observers.push(this.entry);
          }
          observe(element: Element) {
            this.entry.watched.push(element);
          }
          disconnect() {}
          unobserve() {}
        },
      );
      vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
        callback(0);
        return 1;
      });
      vi.stubGlobal("cancelAnimationFrame", () => {});
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const height = this.classList.contains("panel__head")
          ? heights.head
          : this.classList.contains("panel__content")
            ? heights.content
            : this.classList.contains("panel__foot")
              ? heights.foot
              : 0;
        return { height, width: 400, top: 0, left: 0, right: 400, bottom: height, x: 0, y: 0 } as DOMRect;
      });
    });

    const fits = (calls: readonly Call[]) =>
      calls.filter((call) => call.command === "panel_fit").map((call) => call.args?.height);

    it("given the popup opens, when the content is measured, then the native side is asked for that height", async () => {
      const { calls } = openPanel();
      await rows();

      await waitFor(() => expect(fits(calls)).toContain(410));
    });

    it("given the content grows (more accounts, bigger font), when the observer fires, then a new height is asked", async () => {
      const { calls } = openPanel();
      await rows();
      await waitFor(() => expect(fits(calls)).toContain(410));

      heights.content = 700;
      act(() => {
        for (const observer of observers) observer.callback();
      });

      await waitFor(() => expect(fits(calls)).toContain(810));
    });

    it("given the same height again, when the window resize event fires, then it is not asked twice", async () => {
      const { calls } = openPanel();
      await rows();
      await waitFor(() => expect(fits(calls)).toContain(410));
      const before = fits(calls).length;

      act(() => {
        window.dispatchEvent(new Event("resize"));
      });

      expect(fits(calls)).toHaveLength(before);
    });

    it("given the browser zoom changes, when the window resizes and the content changes, then the new height is asked", async () => {
      const { calls } = openPanel();
      await rows();
      await waitFor(() => expect(fits(calls)).toContain(410));

      heights.content = 380;
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });

      await waitFor(() => expect(fits(calls)).toContain(490));
    });
  });

  it("given the native side refuses or fails, when the height is asked, then the popup keeps working", async () => {
    const panel = createPanelGateway(async () => {
      throw new Error("no window");
    });
    expect(await panel.fitHeight(400)).toBe(false);
    expect(await createPanelGateway(async () => true).fitHeight(400)).toBe(true);
  });

  it("given a height, when asked, then the native command gets it in logical pixels", async () => {
    const seen: Call[] = [];
    await createPanelGateway(async (command, args) => {
      seen.push({ command, args });
      return true;
    }).fitHeight(512);

    expect(seen).toEqual([{ command: "panel_fit", args: { height: 512 } }]);
  });
});

describe("switching accounts in the tray popup (AC-37)", () => {
  it("given the list, when it renders, then every account that is not in use and has room has a Use button, and the others do not", async () => {
    openPanel({ fixture: "states" });

    const list = await rows();

    const byName = (name: string) => list.find((row) => within(row).queryByText(name) !== null);
    expect(within(byName("Conta A") as HTMLElement).queryByRole("button")).toBeNull();
    expect(within(byName("Conta B") as HTMLElement).queryByRole("button")).toBeNull();
    expect(
      within(byName("Conta C") as HTMLElement).getByRole("button", { name: "Usar esta conta: Conta C" }),
    ).toBeTruthy();
    expect(within(byName("Conta D") as HTMLElement).queryByRole("button")).toBeNull();
    expect(within(byName("Conta E") as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("given a Use button, when clicked, then the same confirmation dialog of the Accounts screen asks, and nothing is answered yet", async () => {
    const { calls } = openPanel({ fixture: "total" });
    const use = await screen.findByRole("button", { name: "Usar esta conta: Conta 3" });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(use);

    const asking = await screen.findByRole("dialog", { name: "Trocar de conta?" }, { timeout: 5000 });
    expect(within(asking).getByText("Switch to the account Conta 3")).toBeTruthy();
    expect(startedOperations(calls)).toHaveLength(1);
    expect(startedOperations(calls)[0]?.args).toMatchObject({ operation: { kind: "swap", id: "conta-3" } });
    expect(calls.filter((call) => call.command === "account_session_decide")).toHaveLength(0);
  });

  it("given the dialog, when the person confirms, then the switch is done, the new account is in use and Undo is offered", async () => {
    const { calls } = openPanel({ fixture: "total" });
    const use = await screen.findByRole("button", { name: "Usar esta conta: Conta 3" });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(use);
    const asking = await screen.findByRole("dialog", { name: "Trocar de conta?" }, { timeout: 5000 });

    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Agora você está usando Conta 3.");
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
    const active = screen.getByRole("region", { name: "Conta em uso" });
    await waitFor(() => expect(within(active).getByText("Conta 3")).toBeTruthy());
    expect(calls.filter((call) => call.command === "account_session_decide")[0]?.args).toEqual({
      requestId: 1,
      approve: true,
      method: "button",
    });
  });

  it("given the dialog, when the person cancels, then nothing switches and the popup says so", async () => {
    const { calls } = openPanel({ fixture: "total" });
    const use = await screen.findByRole("button", { name: "Usar esta conta: Conta 2" });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(use);
    const asking = await screen.findByRole("dialog", { name: "Trocar de conta?" }, { timeout: 5000 });

    fireEvent.click(within(asking).getByRole("button", { name: "Cancelar" }));

    await screen.findByText("Nada mudou.");
    expect(calls.filter((call) => call.command === "account_session_decide")[0]?.args?.approve).toBe(false);
    const active = screen.getByRole("region", { name: "Conta em uso" });
    expect(within(active).getByText("Conta 1")).toBeTruthy();
  });

  it("given a switch in progress, when it runs, then the other Use buttons wait and the popup shows it is switching", async () => {
    openPanel({ fixture: "total" });
    const use = await screen.findByRole("button", { name: "Usar esta conta: Conta 3" });
    await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(use);

    await screen.findByText("Trocando de conta...");
    const other = screen.getByRole("button", { name: "Usar esta conta: Conta 4" });
    expect((other as HTMLButtonElement).disabled).toBe(true);
  });

  it("given a popup without the account actions, when it renders, then it only shows and has no Use button", async () => {
    openPanel({ fixture: "total", withActions: false });

    await rows();

    expect(screen.queryByRole("button", { name: /Usar/ })).toBeNull();
  });
});
