// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import statusDefault from "../contracts/fixtures/auto-status-default-mode.v1.json" with { type: "json" };
import type { AutoStatusExtended } from "../src/contracts/autoSwap";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import type { AutoSwapSources } from "../src/features/autoswap";
import { AutoSwapPanel } from "../src/features/autoswap";
import { AccountsView } from "../src/features/status";
import { Locale } from "../src/i18n";
import { createAutoSwapPort } from "../src/platform/autoswap";
import { createCcaGateway } from "../src/platform/cca";
import { createInsightsPort } from "../src/platform/history";
import type { NativeInvoke } from "../src/platform/runtime";
import { createStartupGateway } from "../src/platform/startup";

/** A hora das fixtures do contrato: o painel conta a partir daqui. */
const FIXTURE_NOW = new Date("2026-12-15T14:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXTURE_NOW);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function sourcesFor(invoke: NativeInvoke, enabled: boolean | null = true): AutoSwapSources {
  const insights = createInsightsPort(invoke);
  return {
    port: createAutoSwapPort(invoke),
    readEnabled: async () =>
      enabled === null
        ? { ok: false, error: { code: "command-failed", detail: null, ccaCode: null } }
        : { ok: true, value: enabled },
    readGuard: async () => (await insights.readHealth()).guard,
  };
}

function screenOn(state: string, locale: Locale = Locale.PtBr, enabled: boolean | null = true) {
  const invoke = createFixtureInvoke(`?demo=autoswap&state=${state}`);
  return render(
    createElement(AccountsView, {
      gateway: createCcaGateway(invoke),
      startup: createStartupGateway(invoke),
      locale,
      timeZone: "UTC",
      autoSwap: sourcesFor(invoke, enabled),
    }),
  );
}

const panel = async () => screen.findByRole("region", { name: /Troca automática|Automatic swap/ });

describe("panel Troca automática (AC-38)", () => {
  it("given the default state, when Contas opens, then the panel shows state, mode, decision with a plain reason and the chosen account", async () => {
    screenOn("default");

    const box = await panel();
    await within(box).findByText("Trocar para Conta B");
    expect(within(box).getByText("Ligada")).toBeDefined();
    expect(within(box).getByText("Modo: Padrão")).toBeDefined();
    expect(within(box).getByText("Passou do limite de troca; vai para a melhor conta.")).toBeDefined();
    expect(within(box).getByText("Conta A · Trabalho · 42% na janela de 5 h")).toBeDefined();
    expect(within(box).getByRole("link", { name: "Ajustes" }).getAttribute("href")).toBe("#/settings");
  });

  it("given decisions in the history, when the panel reads them, then the last swap shows time, accounts, reason and origin", async () => {
    screenOn("default");

    const box = await panel();
    const row = (await within(box).findByText("Última troca")).closest("div") as HTMLElement;
    expect(row.textContent).toContain("14:00 · Conta A para Conta B");
    expect(row.textContent).toContain(
      "Passou do limite de troca; vai para a melhor conta. · pela rotina agendada",
    );
  });

  it("given the schedule, when the panel counts down, then the next evaluation, the last measurement, the guard, the priority and the week show", async () => {
    screenOn("default");

    const box = await panel();
    await within(box).findByText("em 38 s");
    expect(within(box).getByText("há 51 s")).toBeDefined();
    expect(within(box).getByText("Livre")).toBeDefined();
    expect(within(box).getByText("Nenhuma")).toBeDefined();
    expect(within(box).getByText("Ligada · janela de 15 h antes da renovação")).toBeDefined();
  });

  it("given the ranking, when the panel explains the choice, then each account has plain text and the left-out ones say why", async () => {
    screenOn("default");

    const box = await panel();
    await within(box).findByRole("heading", { name: "Por que Conta B?" });
    expect(
      within(box).getByText(
        /sobram 42% · a folga expira às 23:00 · folga efetiva de 88 pontos · dá para cerca de 2 h 20 min/,
      ),
    ).toBeDefined();
    expect(within(box).getByText(/Ficou atrás da primeira/)).toBeDefined();
    expect(within(box).getByText("Sobra pouco para valer a troca.")).toBeDefined();
    expect(within(box).getByText("As regras de pastas não permitem esta conta agora.")).toBeDefined();
    expect(within(box).getByText("Ranking da última avaliação, sem nova medida.")).toBeDefined();
  });

  it("given the decision history, when shown, then it is newest first with plain reasons, the balance reason included and no raw code", async () => {
    screenOn("default");

    const box = await panel();
    const items = await within(box).findAllByRole("listitem");
    const history = items.filter((item) => item.querySelector("time") !== null);
    expect(history[0]?.textContent).toContain("trocouConta A para Conta B: Passou do limite de troca");
    expect(
      history.some((item) => item.textContent?.includes("Uma conta está bem mais leve que a em uso")),
    ).toBe(true);
    expect(history.some((item) => item.textContent?.includes("Conta A em 84%: Dentro do limite"))).toBe(true);
    expect(box.textContent).not.toMatch(
      /future-reason-code|exit-threshold|balance-spread|lower-ranked|below-min-slack/,
    );
  });

  it("given a reason code the app does not know, when shown, then the generic text appears", async () => {
    screenOn("default");

    const box = await panel();
    const items = await within(box).findAllByRole("listitem");
    expect(
      items.some((item) =>
        item.textContent?.includes("Conta A em 20%: Uma decisão que não dá para detalhar aqui."),
      ),
    ).toBe(true);
  });

  it("given the Balancear mode, when shown, then the name and the balance reason are in words", async () => {
    screenOn("balance");

    const box = await panel();
    await within(box).findByText("Modo: Balancear");
    expect(
      within(box).getAllByText(
        /Uma conta está bem mais leve que a em uso; ela passa a ser a conta em uso \(modo Balancear\)/,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("given a mode that only notifies, when the rule would swap, then the panel says it only notifies", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default");
    const port = createAutoSwapPort(invoke);
    const only = { ...(await port.readStatus()) } as { ok: true; value: AutoStatusExtended };
    const sources: AutoSwapSources = {
      ...sourcesFor(invoke),
      port: {
        ...port,
        readStatus: async () => ({ ok: true, value: { ...only.value, mode: "notify-only" } }),
      },
    };
    render(<AutoSwapPanel sources={sources} readings={[]} locale={Locale.PtBr} timeZone="UTC" />);

    const box = await panel();
    await within(box).findByText("Modo: Só avisar");
    expect(within(box).getByText("Trocaria para conta-b; o modo só avisa.")).toBeDefined();
  });

  it.each([
    ["holding", "Conta B, mantida em uso até 17:41 (restam 03:41)"],
    ["relaying", /conta-b descansa até 16:30|Conta B descansa até 16:30/],
    ["waiting", /esperando/],
  ])(
    "given a priority in the %s phase, when shown, then the line says it in words",
    async (state, expected) => {
      screenOn(state);

      const box = await panel();
      const row = (await within(box).findByText("Prioridade", { selector: "dt" })).closest(
        "div",
      ) as HTMLElement;
      await waitFor(() => expect(row.textContent).not.toContain("Nenhuma"));
      if (typeof expected === "string") expect(row.textContent).toContain(expected);
      else expect(row.textContent).toMatch(expected);
      expect(row.textContent).not.toMatch(/holding|relaying|waiting/);
    },
  );

  it("given the week expiry off, when shown, then the row says off", async () => {
    screenOn("holding");

    const box = await panel();
    await within(box).findByText("Prioridade", { selector: "dt" });
    expect(within(box).getByText("Desligada", { selector: "dd" })).toBeDefined();
  });

  it("given no measurement, when the panel is shown, then there is no invented number, only the state", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default");
    const port = createAutoSwapPort(invoke);
    const auto = await port.readStatus();
    const simulation = await port.readSimulation();
    if (!auto.ok || !simulation.ok) throw new Error("fixture did not parse");
    const sources: AutoSwapSources = {
      port: {
        ...port,
        readStatus: async () => ({
          ok: true,
          value: { ...auto.value, lastMeasuredAt: null, nextCheckAt: null, lastDecision: null },
        }),
        readSimulation: async () => ({
          ok: true,
          value: {
            ...simulation.value,
            measurements: [{ accountId: "conta-d", measuredAt: null, ageMinutes: null }],
            decision: { ...simulation.value.decision, ranking: [], rejected: [] },
          },
        }),
      },
      readEnabled: async () => ({ ok: true, value: true }),
    };
    render(<AutoSwapPanel sources={sources} readings={[]} locale={Locale.PtBr} timeZone="UTC" />);

    const box = await panel();
    await within(box).findByText("Ainda sem medição");
    expect(within(box).getByText("Sem avaliação agendada")).toBeDefined();
    expect(within(box).getByText("Sem medição: conta-d")).toBeDefined();
    expect(within(box).queryByText(/^há /)).toBeNull();
    expect(within(box).queryByRole("heading", { name: /Por que/ })).toBeNull();
  });

  it("given the English locale, when the panel opens, then the labels and reasons are in English", async () => {
    screenOn("default", Locale.En);

    const box = await panel();
    await within(box).findByText("Switch to Conta B");
    expect(within(box).getByText("Mode: Default")).toBeDefined();
    expect(within(box).getByText("Passed the swap limit; goes to the best account.")).toBeDefined();
    expect(within(box).getByText("On")).toBeDefined();
  });

  it("given a setting that cannot be read, when shown, then the state says not read instead of on or off", async () => {
    screenOn("default", Locale.PtBr, null);

    const box = await panel();
    await within(box).findByText("Sem leitura", { selector: ".ui-badge" });
  });

  it("given the automatic swap off, when shown, then the badge says off", async () => {
    screenOn("default", Locale.PtBr, false);

    const box = await panel();
    await within(box).findByText("Desligada", { selector: ".ui-badge" });
  });
});

describe("notices (AC-38)", () => {
  it("given the one-time migration notice, when shown, then it informs and can be dismissed for good", async () => {
    const first = screenOn("default");

    const box = await panel();
    const banner = await within(box).findByText(/As janelas da semana passaram de 12 para 15 horas/);
    fireEvent.click(
      within(banner.closest("[role=status]") as HTMLElement).getByRole("button", { name: "Dispensar" }),
    );
    expect(within(box).queryByText(/passaram de 12 para 15 horas/)).toBeNull();

    first.unmount();
    screenOn("default");
    const again = await panel();
    await within(again).findByText("Trocar para Conta B");
    expect(within(again).queryByText(/passaram de 12 para 15 horas/)).toBeNull();
  });

  it("given an invalid week window notice, when shown, then it is a warning that stays", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default");
    const port = createAutoSwapPort(invoke);
    const sources: AutoSwapSources = {
      ...sourcesFor(invoke),
      port: {
        ...port,
        readStatus: async () => ({
          ok: true,
          value: {
            ...(statusDefault as AutoStatusExtended),
            notices: [
              { code: "week-window-invalid", at: "2026-12-15T09:00:00.000Z" },
              { code: "notice-from-the-future", at: "2026-12-15T09:00:00.000Z", message: "x" },
            ],
          },
        }),
      },
    };
    render(<AutoSwapPanel sources={sources} readings={[]} locale={Locale.PtBr} timeZone="UTC" />);

    const box = await panel();
    const warning = await within(box).findByText(/Um valor de janela da semana não é permitido/);
    expect(warning.closest("[role=alert]")).not.toBeNull();
    expect(within(box).queryByRole("button", { name: "Dispensar" })).toBeNull();
    expect(box.textContent).not.toContain("notice-from-the-future");
  });
});

describe("old cca, loading and errors (AC-39)", () => {
  it("given a cca without auto-explain, when Contas opens, then the panel gives way to the update notice and the cards stay", async () => {
    screenOn("old");

    expect(await screen.findByText("Atualize o cca para ver a troca automática")).toBeDefined();
    expect(screen.queryByRole("region", { name: "Troca automática" })).toBeNull();
    expect((await screen.findAllByRole("article")).length).toBeGreaterThan(0);
  });

  it("given a cca that does not know capabilities, when Contas opens, then the same notice shows", async () => {
    screenOn("legacy");

    expect(await screen.findByText("Atualize o cca para ver a troca automática")).toBeDefined();
  });

  it("given the panel is reading, when it opens, then it shows the loading state", async () => {
    const never = () => new Promise<never>(() => undefined);
    const sources: AutoSwapSources = {
      port: { readStatus: never, readSimulation: never, readDecisions: never },
    };
    render(<AutoSwapPanel sources={sources} readings={[]} locale={Locale.PtBr} />);

    expect(await screen.findByText("Lendo a troca automática")).toBeDefined();
  });

  it("given reads that fail, when the panel opens, then it explains and retries", async () => {
    screenOn("error");

    expect(await screen.findByText("Não foi possível ler a troca automática")).toBeDefined();
    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    expect(await screen.findByText("Não foi possível ler a troca automática")).toBeDefined();
  });

  it("given no automatic swap source, when Contas opens, then there is no panel", async () => {
    const invoke = createFixtureInvoke("?demo=autoswap&state=default");
    render(
      createElement(AccountsView, {
        gateway: createCcaGateway(invoke),
        startup: createStartupGateway(invoke),
        locale: Locale.PtBr,
      }),
    );

    expect((await screen.findAllByRole("article")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("region", { name: "Troca automática" })).toBeNull();
  });
});

describe("order of the Troca automática card and collapsed history (AC-57)", () => {
  it("given Contas with the panel, when it opens, then the card sits after Uso total das contas and before Início", async () => {
    screenOn("default");

    const box = await panel();
    const usage = await screen.findByRole("heading", { name: "Uso total das contas" });
    const startup = screen.getByRole("heading", { name: "Início" });
    const after = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(usage.compareDocumentPosition(box) & after).toBe(after);
    expect(box.compareDocumentPosition(startup) & after).toBe(after);
  });

  it("given the panel, when it opens, then the Histórico de decisões is collapsed and opens on click", async () => {
    screenOn("default");

    const box = await panel();
    const summary = await within(box).findByText("Histórico de decisões");
    const details = summary.closest("details");
    expect(details?.hasAttribute("open")).toBe(false);
    fireEvent.click(summary);
    expect(details?.hasAttribute("open")).toBe(true);
  });
});
