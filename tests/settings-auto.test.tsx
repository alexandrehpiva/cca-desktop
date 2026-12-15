// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import schemaFixture from "../contracts/fixtures/settings-schema-modes.v1.json" with { type: "json" };
import { AUTO_REASON_CODES } from "../src/contracts/autoSwap";
import { settingsSchemaReportSchema } from "../src/contracts/ccaSettings";
import { WithConfirmation } from "../src/features/accounts";
import { SettingsScreen } from "../src/features/settings";
import { createSettingsDemo } from "../src/features/settings/demo";
import { settingsEn } from "../src/features/settings/i18n.en";
import { settingsPtBR } from "../src/features/settings/i18n.pt-BR";
import { isAutoSwapSpec } from "../src/features/settings/model";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createAutoSwapPort } from "../src/platform/autoswap";
import { createInsightsPort } from "../src/platform/history";
import { createNotificationsPort } from "../src/platform/notifications";
import type { NativeInvoke } from "../src/platform/runtime";
import { createSettingsPort } from "../src/platform/settings";

interface Call {
  readonly command: string;
  readonly args: Record<string, unknown> | undefined;
}

/** O lado nativo é o das fixtures (demo.ts), com um registro do que foi pedido a ele. */
function show(state: string | null = null, locale: Locale = Locale.En, withPort = true) {
  const demo = createSettingsDemo(state);
  const calls: Call[] = [];
  const invoke: NativeInvoke = (command, args) => {
    calls.push({ command, args });
    return demo.invoke(command, args);
  };
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
  const settings = createSettingsPort(accounts, invoke);
  const utils = render(
    <WithConfirmation locale={locale}>
      {(confirmation) => (
        <SettingsScreen
          settings={settings}
          insights={createInsightsPort(invoke)}
          notifications={createNotificationsPort(invoke)}
          locale={locale}
          confirmation={confirmation}
          {...(withPort ? { autoSwap: createAutoSwapPort(invoke) } : {})}
        />
      )}
    </WithConfirmation>,
  );
  const field = (key: string) => {
    const found = utils.container.querySelector(`[data-key="${key}"]`);
    if (found === null) throw new Error(`no field ${key}`);
    return found as HTMLElement;
  };
  const writes = () => calls.filter((call) => call.command === "account_session_start");
  return { ...utils, calls, field, writes };
}

const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

const windowInput = async (ui: ReturnType<typeof show>, key: string) => {
  await screen.findByRole("switch", { name: /Switch accounts by itself/ });
  return within(ui.field(key)).getByRole("textbox") as HTMLInputElement;
};

describe("automatic swap grouped by question (AC-41)", () => {
  it("given the modes cca, when the screen opens, then the settings are grouped by question with no technical name", async () => {
    const ui = show(null, Locale.PtBr);

    await screen.findByText("Quando sair da conta em uso");
    for (const title of [
      "Para onde ir",
      "Semana que está para expirar",
      "Minha escolha manual",
      "Ritmo e avisos",
      "Modo",
    ]) {
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    }
    const advanced = ui.container.querySelector(".settings-advanced");
    const main =
      ui.container.querySelector("form")?.textContent?.replace(advanced?.textContent ?? "", "") ?? "";
    expect(main).not.toMatch(/thresholdPercent|harvestWeekHours|minRunwayMinutes|weekExpiryEnabled/);
    expect(advanced?.textContent).toContain("Perto da renovação: janela de 5 h");
    expect(advanced?.textContent).not.toMatch(
      /Nome técnico|nearResetFiveHourMinutes|[a-z][A-Z][a-z]+Percent/,
    );
  });

  it("given every automatic swap key of the schema, when the help is read, then pt-BR and English both have a label and text", () => {
    const specs = settingsSchemaReportSchema.parse(schemaFixture).settings.filter(isAutoSwapSpec);
    expect(specs.map((spec) => spec.key)).toEqual(
      expect.arrayContaining(["minRunwayMinutes", "weekExpiryEnabled", "balance.weekWeight"]),
    );

    for (const spec of specs) {
      for (const messages of [settingsEn, settingsPtBR]) {
        const entry = (messages.fields as Readonly<Record<string, { label: string; hint: string }>>)[
          spec.key
        ];
        expect(entry?.label.trim(), `${spec.key} label`).toBeTruthy();
        expect(entry?.hint.trim(), `${spec.key} hint`).toBeTruthy();
      }
    }
  });

  it("given a field changed from its default, when Restore default is clicked, then the default is back in the field", async () => {
    const ui = show();
    const threshold = (await screen.findByLabelText(/Switch when usage reaches/)) as HTMLInputElement;
    expect(within(ui.field("thresholdPercent")).getByText(/Default: 85/)).toBeTruthy();

    type(threshold, "70");
    fireEvent.click(within(ui.field("thresholdPercent")).getByRole("button", { name: "Restore default" }));

    expect(threshold.value).toBe("85");
  });

  it("given an old cca, when the screen opens, then only the settings the schema lists are drawn", async () => {
    show("pre-modes");

    expect(await screen.findByLabelText(/Switch when usage reaches/)).toBeTruthy();
    expect(screen.queryByRole("switch", { name: /Use the week that is about to expire/ })).toBeNull();
    expect(screen.queryByLabelText(/Least running time on the destination/)).toBeNull();
    expect(screen.queryByRole("radio", { name: "Balance" })).toBeNull();
  });
});

describe("week that is about to expire (AC-42)", () => {
  it("given the defaults, when the screen opens, then the switch is on, the window is 15 h and its share is told", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");

    expect(
      screen
        .getByRole("switch", { name: /Use the week that is about to expire/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(input.value).toBe("15");
    expect(input.disabled).toBe(false);
    expect(within(ui.field("harvestWeekHours")).getByText(/15 h is 8\.9% of the 168 h week/)).toBeTruthy();
    expect(screen.getByTestId("week-effect").textContent).toMatch(
      /renews within 15 h and still has room left is used until it blocks/,
    );
  });

  it("given a window above 30 h, when typed, then only an information note appears and nothing is refused", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");

    type(input, "200");

    expect(within(ui.field("harvestWeekHours")).getByRole("note").textContent).toMatch(
      /used sooner and more often/,
    );
    expect(input.getAttribute("aria-invalid")).toBeNull();
    type(input, "30");
    expect(within(ui.field("harvestWeekHours")).queryByRole("note")).toBeNull();
  });

  it("given the stepper, when plus and minus are pressed, then the window moves by 5 hours", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");
    const field = within(ui.field("harvestWeekHours"));

    fireEvent.click(field.getByRole("button", { name: "More 5" }));
    expect(input.value).toBe("20");
    fireEvent.click(field.getByRole("button", { name: "Less 5" }));
    fireEvent.click(field.getByRole("button", { name: "Less 5" }));
    expect(input.value).toBe("10");
  });

  it("given the switch turned off, when it shows, then the field is disabled, keeps its value and the effect is in words", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");

    fireEvent.click(screen.getByRole("switch", { name: /Use the week that is about to expire/ }));

    expect(input.disabled).toBe(true);
    expect(input.value).toBe("15");
    expect(screen.getByTestId("week-disabled").textContent).toMatch(/The value of 15 h is kept/);
    expect(screen.getByTestId("week-effect").textContent).toMatch(/no special treatment.*leaves at 85%/i);
    const near = within(screen.getByTestId("week-near")).getByRole("textbox") as HTMLInputElement;
    expect(near.disabled).toBe(false);
    expect(near.value).toBe("15");
  });

  it("given the near-renewal week window, when it is edited, then it follows the same step and is independent of the switch", async () => {
    const ui = show();
    await windowInput(ui, "harvestWeekHours");
    const near = within(screen.getByTestId("week-near")).getByRole("textbox") as HTMLInputElement;

    type(near, "13");

    expect(within(ui.field("nearResetWeekHours")).getByText("Use multiples of 5, at least 5.")).toBeTruthy();
    expect(screen.getByTestId("week-near").textContent).toMatch(
      /renews within 45 min, the account stays in use up to 98%/,
    );
  });

  it.each([
    ["0", "Use a window of 5 h or more; to not use it, turn the switch off."],
    ["7", "Use multiples of 5, at least 5."],
    ["12", "Use multiples of 5, at least 5."],
    ["13", "Use multiples of 5, at least 5."],
    ["4", "Use 5 or more."],
  ])("given %s hours typed, when shown, then the field says why (W1, W2, W3)", async (typed, message) => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");

    type(input, typed);

    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(within(ui.field("harvestWeekHours")).getByText(message)).toBeTruthy();
  });

  it.each(["5", "10", "15", "100"])(
    "given %s hours typed, when shown, then no problem is pointed at",
    async (typed) => {
      const ui = show();
      const input = await windowInput(ui, "harvestWeekHours");

      type(input, typed);

      expect(input.getAttribute("aria-invalid")).toBeNull();
    },
  );
});

describe("modes (AC-43)", () => {
  const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;

  it("given the defaults, when the screen opens, then the five modes are offered and Default is the one on", async () => {
    show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    for (const name of ["Default", "Use the most", "Cautious", "Balance", "Only tell me"]) {
      expect(radio(name)).toBeTruthy();
    }
    expect(radio("Default").checked).toBe(true);
    expect(screen.queryByRole("radio", { name: "Custom" })).toBeNull();
  });

  it("given a mode, when chosen and saved, then exactly its keys are written and the week settings are untouched (W11)", async () => {
    const ui = show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(radio("Use the most"));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await screen.findByText("Settings saved.");
    const written = ui
      .writes()
      .map((call) => String((call.args?.operation as { key?: string } | undefined)?.key))
      .sort();
    expect(written).toEqual(["ceilingPercent", "thresholdPercent"]);
  });

  it("given the week switch off and a window of 20, when modes are chosen, then both stay as they were", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");
    fireEvent.click(screen.getByRole("switch", { name: /Use the week that is about to expire/ }));
    type(input, "20");

    for (const name of ["Cautious", "Balance", "Only tell me", "Default"]) fireEvent.click(radio(name));

    expect(
      screen
        .getByRole("switch", { name: /Use the week that is about to expire/ })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(input.value).toBe("20");
  });

  it("given a value that fits no mode, when it shows, then Custom is the one on", async () => {
    show();
    const threshold = await screen.findByLabelText(/Switch when usage reaches/);

    type(threshold, "77");

    expect(radio("Custom").checked).toBe(true);
    expect(screen.getByTestId("mode-help").textContent).toMatch(/combination of your own/);
  });

  it("given the Default mode, when it is on, then the help explains how it works with the real threshold and interval", async () => {
    show(null, Locale.PtBr);
    await screen.findByRole("switch", { name: /Trocar de conta sozinho/ });

    const help = screen.getByTestId("mode-help").textContent ?? "";

    expect(help).toMatch(/^Padrão: fica na conta em uso enquanto ela tem folga\./);
    expect(help).toContain("chega a 85%");
    expect(help).toContain("depois de 30 min");
    expect(help).toContain("Aproveitar a semana que está para expirar");
    expect(help).not.toMatch(/de hoje|sem mudança|\{threshold\}|\{interval\}/);
  });

  it("given the threshold changed, when the Custom mode shows, then no Default text with old numbers is left", async () => {
    show(null, Locale.PtBr);
    const threshold = await screen.findByLabelText(/Trocar quando o uso chegar a/);

    type(threshold, "77");

    expect(screen.getByTestId("mode-help").textContent).toMatch(/^Personalizado:/);
  });

  it("given the Balance note, when read, then it speaks of the account whose week is about to renew, not of burning and harvesting", async () => {
    show(null, Locale.PtBr);
    await screen.findByRole("switch", { name: /Trocar de conta sozinho/ });

    fireEvent.click(screen.getByRole("radio", { name: "Balancear" }));

    const note = within(screen.getByTestId("balance-card")).getByRole("note").textContent ?? "";
    expect(note).toMatch(/a conta cuja semana está para renovar é usada primeiro/);
    expect(note).not.toMatch(/queima|colheita/);
  });

  it("given Use the most, when it is on, then the help describes it without any model detail", async () => {
    show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(radio("Use the most"));

    expect(screen.getByTestId("mode-help").textContent).toMatch(
      /leaves later and spends more of each account/,
    );
    expect(screen.getByTestId("mode-help").textContent).not.toMatch(/model|gain|nil/);
  });

  it("given a cca without auto-modes, when the screen opens, then Balance and Only tell me are hidden", async () => {
    show("no-modes");
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    expect(screen.queryByRole("radio", { name: "Balance" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Only tell me" })).toBeNull();
    expect(radio("Use the most")).toBeTruthy();
    expect(radio("Cautious")).toBeTruthy();
  });
});

describe("Balance fields (AC-44)", () => {
  it("given Balance chosen, when it shows, then the three fields have their defaults, help and the note about the week switch", async () => {
    const ui = show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(screen.getByRole("radio", { name: "Balance" }));

    const card = within(screen.getByTestId("balance-card"));
    expect((card.getByLabelText(/Difference to switch/) as HTMLInputElement).value).toBe("25");
    expect((card.getByLabelText(/Only balance above/) as HTMLInputElement).value).toBe("15");
    expect((card.getByLabelText(/Week weight/) as HTMLInputElement).value).toBe("1.5");
    expect(card.getByText(/Switches when the account in use weighs this much more/)).toBeTruthy();
    expect(card.getByRole("note").textContent).toMatch(/whose week is about to renew is used first/);
    expect(screen.getByTestId("mode-help").textContent).toMatch(/spreads use across the accounts/);
    expect(ui.field("balance.spreadPoints")).toBeTruthy();
  });

  it("given a mode other than Balance, when it shows, then the Balance card is not drawn", async () => {
    show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    expect(screen.queryByTestId("balance-card")).toBeNull();
  });
});

describe("manual choice, notify only and minimum running time (AC-52)", () => {
  it("given the defaults, when the switch is turned on, then the minutes are 30 and 0 turns it off", async () => {
    const ui = show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    const toggle = screen.getByRole("switch", { name: /Respect my manual switch/ });
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(toggle);
    const minutes = within(ui.field("respectManualMinutes")).getByLabelText(
      /For how long/,
    ) as HTMLInputElement;
    expect(minutes.value).toBe("30");
    type(minutes, "0");

    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });

  it("given the schema, when the screen opens, then the minimum running time has help and its default", async () => {
    const ui = show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    const field = within(ui.field("minRunwayMinutes"));
    expect(field.getByText(/does not move to an account that would run out before this time/i)).toBeTruthy();
    expect(field.getByText("Default: 15 min")).toBeTruthy();
  });

  it("given Only tell me, when chosen, then the help says nothing is switched", async () => {
    show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(screen.getByRole("radio", { name: "Only tell me" }));

    expect(screen.getByTestId("mode-help").textContent).toMatch(/does not switch accounts/);
  });
});

describe("see the effect with these values (AC-45)", () => {
  const press = () =>
    fireEvent.click(screen.getByRole("button", { name: "See the effect with these values" }));

  it("given changed values, when the effect is asked for, then cca gets only what differs and nothing is saved", async () => {
    const ui = show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    fireEvent.click(screen.getByRole("radio", { name: "Balance" }));
    type(within(ui.field("harvestWeekHours")).getByRole("textbox"), "20");

    press();

    expect(await screen.findByText("It would switch to work-c.")).toBeTruthy();
    expect(screen.getByText(/Why: The account in use weighs much more than the lightest one/)).toBeTruthy();
    expect(screen.getByText("This is only a simulation. Nothing was saved.")).toBeTruthy();
    const asked = ui.calls.filter((call) => call.command === "cca_auto_simulate");
    expect(asked.map((call) => call.args)).toEqual([{ with: { autoMode: "balance", harvestWeekHours: 20 } }]);
    expect(ui.writes()).toHaveLength(0);
  });

  it("given a simulation that fails, when asked, then the error is explained and can be retried", async () => {
    show("sim-error");
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    press();

    expect(await screen.findByText("Could not simulate now")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("given a value that is not allowed, when asked, then it asks to fix the field first and does not call cca", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");
    type(input, "12");

    press();

    expect(await screen.findByText("Fix the fields pointed at above before simulating.")).toBeTruthy();
    expect(ui.calls.some((call) => call.command === "cca_auto_simulate")).toBe(false);
  });

  it("given a values change after the result, when it shows, then the old result is gone", async () => {
    show();
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    press();
    await screen.findByText("This is only a simulation. Nothing was saved.");

    type(screen.getByLabelText(/Switch when usage reaches/), "70");

    await waitFor(() =>
      expect(screen.queryByText("This is only a simulation. Nothing was saved.")).toBeNull(),
    );
  });

  it("given a cca without auto-explain, when the screen opens, then the button is hidden", async () => {
    show("no-explain");
    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    expect(screen.queryByRole("button", { name: "See the effect with these values" })).toBeNull();
  });

  it("given every reason code of the contract, when the texts are read, then each has plain text in both languages", () => {
    for (const messages of [settingsEn, settingsPtBR]) {
      const reasons = messages.sim.reasons as Readonly<Record<string, string>>;
      for (const code of [...AUTO_REASON_CODES, "unknown"]) expect(reasons[code]?.trim(), code).toBeTruthy();
    }
  });
});

describe("a value that is not allowed (AC-46)", () => {
  it("given a window of 12 hours, when saving, then the field is pointed at and no setting is sent", async () => {
    const ui = show();
    const input = await windowInput(ui, "harvestWeekHours");
    type(input, "12");

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Some fields need attention. Nothing was saved.")).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(ui.writes()).toHaveLength(0);
  });
});
