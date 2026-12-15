// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import statusFixture from "../contracts/fixtures/status.v1.json" with { type: "json" };
import swapLog from "../contracts/fixtures/swap-log-reason-code.v1.json" with { type: "json" };
import { AUTO_REASON_CODES } from "../src/contracts/autoSwap";
import type { SwapRecord } from "../src/contracts/swapLog";
import { autoSwapMessagesFor } from "../src/features/autoswap/messages";
import { HistoryScreen } from "../src/features/history";
import { becauseText } from "../src/features/history/HistoryScreen";
import { historyMessagesFor } from "../src/features/history/messages";
import { Locale } from "../src/i18n";
import { createCcaGateway } from "../src/platform/cca";
import { createInsightsPort } from "../src/platform/history";

afterEach(cleanup);

const record = (patch: Partial<SwapRecord>): SwapRecord => ({
  id: "r1",
  kind: "swap",
  from: "work-a",
  to: "work-b",
  startedAt: "2026-12-14T09:00:00.000Z",
  finishedAt: "2026-12-14T09:00:02.000Z",
  outcome: "committed",
  reason: null,
  failedStep: null,
  ...patch,
});

describe("history explains by reason code (AC-40)", () => {
  it.each([Locale.PtBr, Locale.En])(
    "given every reason code in %s, when a swap carries it, then the text is the plain reason, never the code",
    (locale) => {
      const history = historyMessagesFor(locale);
      const reasons = autoSwapMessagesFor(locale).reasons;

      for (const code of AUTO_REASON_CODES) {
        const text = becauseText(history, record({ reasonCode: code, origin: "scheduled" }), locale);
        expect(text, code).toBe(reasons[code]);
        expect(text, code).not.toContain(code);
      }
    },
  );

  it("given a swap with no code, when explained, then it falls back to the origin", () => {
    const history = historyMessagesFor(Locale.PtBr);

    expect(becauseText(history, record({ origin: "limit-hook" }), Locale.PtBr)).toBe(
      history.because["limit-hook"],
    );
    expect(becauseText(history, record({ reasonCode: null, origin: "app" }), Locale.PtBr)).toBe(
      history.because.app,
    );
    expect(becauseText(history, record({}), Locale.PtBr)).toBe(history.because.unknown);
  });

  it("given a code the app does not know, when explained, then it falls back to the origin or, without one, to the generic reason", () => {
    const history = historyMessagesFor(Locale.PtBr);
    const generic = autoSwapMessagesFor(Locale.PtBr).reasons.unknown;

    expect(
      becauseText(history, record({ reasonCode: "future-code", origin: "scheduled" }), Locale.PtBr),
    ).toBe(history.because.scheduled);
    expect(becauseText(history, record({ reasonCode: "future-code" }), Locale.PtBr)).toBe(generic);
  });

  it("given the swap log with and without codes, when the screen opens, then each row shows its reason or its origin", async () => {
    const invoke = async (command: string, args?: Record<string, unknown>) => {
      if (command === "cca_status") return statusFixture;
      if (command === "cca_read") {
        switch (args?.reading) {
          case "swap-log":
            return swapLog;
          case "auto-status":
            return {
              version: 1,
              lastTickAt: null,
              sinceTickSeconds: null,
              silentLimitSeconds: 900,
              silent: false,
              nextCheckAt: null,
              lastMeasuredAt: null,
            };
          case "guard-status":
            return { version: 1, paused: null, lastCheck: null };
          default:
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
      }
      throw new Error(`unexpected command ${command}`);
    };
    render(
      <HistoryScreen
        insights={createInsightsPort(invoke)}
        status={createCcaGateway(invoke)}
        schedules={{ changeSchedule: async () => ({ ok: true, value: { ok: true } }) }}
        locale={Locale.PtBr}
        now={() => new Date("2026-12-15T12:00:00.000Z")}
      />,
    );

    const rows = await screen.findAllByRole("row");
    const text = rows.map((row) => within(row).queryAllByRole("cell")[2]?.textContent ?? "");
    expect(text.some((cell) => cell.startsWith("Passou do limite de troca; vai para a melhor conta."))).toBe(
      true,
    );
    expect(
      text.some((cell) => cell.startsWith("Outra conta tem semana prestes a renovar; vai gastá-la.")),
    ).toBe(true);
    expect(text.some((cell) => cell.startsWith("Pedida no terminal."))).toBe(true);
    expect(document.body.textContent).not.toMatch(/exit-threshold|harvest-expiring/);
  });
});
