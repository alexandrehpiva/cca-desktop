// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { WithConfirmation } from "../src/features/accounts";
import type { AutoSwapSources } from "../src/features/autoswap";
import { SettingsScreen } from "../src/features/settings";
import { createSettingsDemo } from "../src/features/settings/demo";
import { AccountsView } from "../src/features/status";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createAutoSwapPort } from "../src/platform/autoswap";
import { createCcaGateway } from "../src/platform/cca";
import { createInsightsPort } from "../src/platform/history";
import { createNotificationsPort } from "../src/platform/notifications";
import type { NativeInvoke } from "../src/platform/runtime";
import { createSettingsPort } from "../src/platform/settings";
import { createStartupGateway } from "../src/platform/startup";

const NOTICE_KEY = "cca-desktop.autoswap.notice-dismissed.auto-default-on";
const PT_NOTICE = /A troca automática vem ligada: o cca troca de conta sozinho/;
const EN_NOTICE = /The automatic swap comes on: cca swaps accounts by itself/;

function settingsOn(state: string | null, locale: Locale) {
  const demo = createSettingsDemo(state);
  const calls: { command: string; args: Record<string, unknown> | undefined }[] = [];
  const invoke: NativeInvoke = (command, args) => {
    calls.push({ command, args });
    return demo.invoke(command, args);
  };
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
  const settings = createSettingsPort(accounts, invoke);
  const insights = createInsightsPort(invoke);
  const notifications = createNotificationsPort(invoke);
  const autoSwap = createAutoSwapPort(invoke);
  render(
    <WithConfirmation locale={locale}>
      {(confirmation) => (
        <SettingsScreen
          settings={settings}
          insights={insights}
          notifications={notifications}
          locale={locale}
          confirmation={confirmation}
          autoSwap={autoSwap}
        />
      )}
    </WithConfirmation>,
  );
  return calls;
}

function sourcesFor(invoke: NativeInvoke): AutoSwapSources {
  const insights = createInsightsPort(invoke);
  return {
    port: createAutoSwapPort(invoke),
    readEnabled: async () => ({ ok: true, value: true }),
    readGuard: async () => (await insights.readHealth()).guard,
  };
}

beforeEach(() => {
  window.localStorage.clear();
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

describe("automatic swap on by default (AC-55)", () => {
  it("given the cca default, when Settings opens, then the switch is on and its default reads on", async () => {
    settingsOn(null, Locale.En);

    const toggle = await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByText("Default: on").length).toBeGreaterThan(0);
  });

  it("given the swap is on, when the switch is turned off and saved, then it is written without asking for a confirmation", async () => {
    const calls = settingsOn(null, Locale.En);
    fireEvent.click(await screen.findByRole("switch", { name: /Switch accounts by itself/ }));

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await screen.findByText("Settings saved.");
    expect(screen.queryByRole("dialog")).toBeNull();
    const writes = calls.filter((call) => call.command === "account_session_start");
    expect(writes.map((call) => call.args?.operation)).toEqual([
      { kind: "settings-set", key: "autoSwap", value: "false" },
    ]);
  });

  it.each([
    [Locale.PtBr, PT_NOTICE],
    [Locale.En, EN_NOTICE],
  ])(
    "given there is no configuration file, when Settings opens in %s, then the notice is in the app's words",
    async (locale, expected) => {
      settingsOn(null, locale);

      expect(await screen.findByText(expected)).toBeTruthy();
      expect(screen.queryByText(/Automatic swap is on by default/)).toBeNull();
    },
  );

  it("given the notice, when it is dismissed, then it goes away and is remembered", async () => {
    settingsOn(null, Locale.PtBr);
    await screen.findByText(PT_NOTICE);

    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));

    await waitFor(() => expect(screen.queryByText(PT_NOTICE)).toBeNull());
    expect(window.localStorage.getItem(NOTICE_KEY)).toBe("1");
    cleanup();
    settingsOn(null, Locale.PtBr);
    await screen.findByRole("switch", { name: /Trocar de conta sozinho/ });
    expect(screen.queryByText(PT_NOTICE)).toBeNull();
  });

  it("given a configuration file already exists, when Settings opens, then there is no notice", async () => {
    settingsOn("configured", Locale.En);

    await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    expect(screen.queryByText(EN_NOTICE)).toBeNull();
  });

  it("given the panel on Contas and no configuration file, when it loads, then it shows the notice and dismissing it is remembered", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default-on");
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.PtBr,
        timeZone: "UTC",
        autoSwap: sourcesFor(invoke),
      }),
    );

    expect(await screen.findByText(/Para desligar, use o interruptor nos Ajustes/)).toBeTruthy();
    expect(screen.queryByText(/Automatic swap is on by default/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));

    await waitFor(() =>
      expect(screen.queryByText(/Para desligar, use o interruptor nos Ajustes/)).toBeNull(),
    );
    expect(window.localStorage.getItem(NOTICE_KEY)).toBe("1");
  });
});
