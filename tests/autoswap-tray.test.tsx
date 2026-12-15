// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import type { AutoSwapSources } from "../src/features/autoswap";
import { PanelView } from "../src/features/status";
import { Locale } from "../src/i18n";
import { createAutoSwapPort } from "../src/platform/autoswap";
import { createCcaGateway } from "../src/platform/cca";
import { createPanelGateway } from "../src/platform/panel";

/** A hora das fixtures do contrato: a linha conta a partir daqui. */
const FIXTURE_NOW = new Date("2026-12-15T14:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXTURE_NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function tray(state: string, enabled: boolean | null = true, locale: Locale = Locale.PtBr) {
  const invoke = createFixtureInvoke(`?demo=autoswap&state=${state}`);
  const sources: AutoSwapSources = {
    port: createAutoSwapPort(invoke),
    readEnabled: async () =>
      enabled === null
        ? { ok: false, error: { code: "command-failed", detail: null, ccaCode: null } }
        : { ok: true, value: enabled },
  };
  return render(
    createElement(PanelView, {
      gateway: createCcaGateway(invoke),
      panel: createPanelGateway(invoke),
      locale,
      timeZone: "UTC",
      autoSwap: sources,
    }),
  );
}

describe("tray status line (AC-51)", () => {
  it("given the schedule on, when the tray opens, then one line says on, the mode and the next evaluation", async () => {
    tray("default");

    expect(
      await screen.findByText("Troca automática: ligada, modo Padrão · próxima avaliação em 38 s"),
    ).toBeDefined();
  });

  it("given the automatic swap off, when the tray opens, then the line says off", async () => {
    tray("default", false);

    expect(await screen.findByText("Troca automática: desligada")).toBeDefined();
  });

  it("given English, when the tray opens, then the line is in English", async () => {
    tray("balance", true, Locale.En);

    expect(
      await screen.findByText("Automatic swap: on, Balance mode · next evaluation in 38 s"),
    ).toBeDefined();
  });

  it("given a setting that cannot be read, when the tray opens, then the line does not claim anything", async () => {
    tray("default", null);

    await screen.findByText("Todas as contas");
    expect(screen.queryByText(/Troca automática:/)).toBeNull();
  });

  it("given no source, when the tray opens, then the tray is the one it always was", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default");
    render(
      createElement(PanelView, {
        gateway: createCcaGateway(invoke),
        panel: createPanelGateway(invoke),
        locale: Locale.PtBr,
      }),
    );

    await screen.findByText("Todas as contas");
    expect(screen.queryByText(/Troca automática:/)).toBeNull();
  });
});
