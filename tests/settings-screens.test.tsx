// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WithConfirmation } from "../src/features/accounts";
import { HistoryScreen } from "../src/features/history";
import { SettingsScreen } from "../src/features/settings";
import { createSettingsDemo } from "../src/features/settings/demo";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createCcaGateway } from "../src/platform/cca";
import { createInsightsPort } from "../src/platform/history";
import { createNotificationsPort } from "../src/platform/notifications";
import { createSettingsPort } from "../src/platform/settings";

/** O lado nativo é o das fixtures (demo.ts); as portas, o contrato e as telas são os de verdade. */
function show(kind: "settings" | "history", state: string | null = null, locale: Locale = Locale.En) {
  const { invoke } = createSettingsDemo(state);
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
  const settings = createSettingsPort(accounts, invoke);
  const insights = createInsightsPort(invoke);
  return render(
    kind === "settings" ? (
      <WithConfirmation locale={locale}>
        {(confirmation) => (
          <SettingsScreen
            settings={settings}
            insights={insights}
            notifications={createNotificationsPort(invoke)}
            locale={locale}
            confirmation={confirmation}
          />
        )}
      </WithConfirmation>
    ) : (
      createElement(HistoryScreen, {
        insights,
        status: createCcaGateway(invoke),
        schedules: settings,
        locale,
      })
    ),
  );
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

const failure = { code: "command-failed", detail: null, ccaCode: null } as const;

describe("settings screen (AC-14, AC-15)", () => {
  it("given an old cca, when the screen opens, then it asks to update cca and shows no field", async () => {
    show("settings", "legacy");

    expect(await screen.findByText("Update cca to change these settings")).toBeTruthy();
    expect(screen.queryByLabelText(/Switch when usage reaches/)).toBeNull();
  });

  it("given a read that fails, when the screen opens, then the error is explained and can be retried", async () => {
    show("settings", "error");

    expect(await screen.findByText("Could not read the settings")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("given a value above the limit, when saving, then the field is pointed at and nothing is sent", async () => {
    show("settings");
    const field = await screen.findByLabelText(/Switch when usage reaches/);

    fireEvent.change(field, { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });

  it("given a change that needs no confirmation, when saving, then it is saved without a dialog", async () => {
    show("settings");
    const field = await screen.findByLabelText(/Switch when usage reaches/);

    fireEvent.change(field, { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText(/saved/i)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("given automatic switching turned on, when saving, then a confirmation is asked and Confirm saves it", async () => {
    show("settings", "auto-off");
    const toggle = await screen.findByRole("switch", { name: /Switch accounts by itself/ });
    const was = toggle.getAttribute("aria-checked");

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(screen.getByText(/saved/i)).toBeTruthy());
    expect(was).toBe("false");
  });

  it("given the confirmation is denied, when saving, then the setting stays as it was and the screen says so", async () => {
    show("settings", "auto-off");
    const toggle = await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText(/Not confirmed/)).toBeTruthy();
  });

  it("given the confirmation opens, when it shows, then the first focus is Cancel and Escape denies", async () => {
    show("settings", "auto-off");
    const toggle = await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog");
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));

    expect(await screen.findByText(/Not confirmed/)).toBeTruthy();
  });

  it("given the owner prefers Portuguese, when it opens, then the product text is in pt-BR", async () => {
    show("settings", null, Locale.PtBr);

    expect(await screen.findByRole("button", { name: "Salvar mudanças" })).toBeTruthy();
  });
});

describe("history and health (AC-16)", () => {
  it("given the journal, when the screen opens, then each row shows when, from and to, why and who asked", async () => {
    show("history");

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row").length).toBeGreaterThan(1);
    for (const column of ["When", "Who asked"]) {
      expect(within(table).getAllByText(new RegExp(column, "i")).length).toBeGreaterThan(0);
    }
  });

  it("given an empty journal, when the screen opens, then an empty state is shown instead of a table", async () => {
    show("history", "empty");

    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    expect(await screen.findByText("No activity yet")).toBeTruthy();
  });

  it("given a failing read, when the screen opens, then the error state offers a retry", async () => {
    show("history", "error");

    expect(await screen.findByRole("button", { name: /Try again/i })).toBeTruthy();
  });

  it("given the guard and the router are stopped, when the screen opens, then the health panel says so", async () => {
    show("history", "paused");

    expect((await screen.findAllByText("Paused")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Stopped").length).toBeGreaterThan(0);
  });
});

describe("no text of cca reaches the screen", () => {
  it("given a swap whose record carries an English sentence from cca, when History opens, then the sentence is not shown", async () => {
    show("history");

    await screen.findAllByRole("row");

    expect(document.body.textContent).not.toContain("A session wrote the login 3 seconds ago");
    expect(screen.queryByText("cca details")).toBeNull();
  });

  it("given a setting the app has no text for, when the schema lists it, then it is left out instead of showing its technical name or English description", async () => {
    const { invoke } = createSettingsDemo(null);
    const unknown = {
      key: "futureSwitchThing",
      group: "smart-swap",
      kind: "number",
      description: "An internal knob that only cca knows",
      default: 3,
      confirmation: "none",
    };
    const wrapped: typeof invoke = async (command, args) => {
      const answer = await invoke(command, args);
      if (command === "cca_read" && args?.reading === "settings-schema") {
        const report = answer as { settings: unknown[] };
        return { ...report, settings: [...report.settings, unknown] };
      }
      if (command === "cca_read" && args?.reading === "settings-get") {
        const report = answer as { settings: unknown[] };
        return {
          ...report,
          settings: [...report.settings, { key: unknown.key, value: 3, default: 3, isDefault: true }],
        };
      }
      return answer;
    };
    const accounts = createAccountGateway(wrapped, () => ({ onmessage: () => undefined }));
    render(
      <WithConfirmation locale={Locale.En}>
        {(confirmation) => (
          <SettingsScreen
            settings={createSettingsPort(accounts, wrapped)}
            insights={createInsightsPort(wrapped)}
            notifications={createNotificationsPort(wrapped)}
            locale={Locale.En}
            confirmation={confirmation}
          />
        )}
      </WithConfirmation>,
    );

    await screen.findByRole("switch", { name: /Switch accounts by itself/ });

    expect(document.body.textContent).not.toMatch(/futureSwitchThing|internal knob/);
  });

  it.each([
    [true, "Also these accounts: Personal"],
    [false, "Also these accounts: an account that no longer exists"],
  ])(
    "given a folder rule naming one account, when the policy shows (names known: %s), then it reads the name, never the id",
    async (known, expected) => {
      const { invoke } = createSettingsDemo(null);
      const accounts = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
      const gateway = createCcaGateway(invoke);
      render(
        <WithConfirmation locale={Locale.En}>
          {(confirmation) => (
            <SettingsScreen
              settings={createSettingsPort(accounts, invoke)}
              insights={createInsightsPort(invoke)}
              notifications={createNotificationsPort(invoke)}
              locale={Locale.En}
              confirmation={confirmation}
              {...(known
                ? { status: gateway }
                : {
                    status: { ...gateway, readStatus: async () => ({ ok: false as const, error: failure }) },
                  })}
            />
          )}
        </WithConfirmation>,
      );

      expect(await screen.findByText(expected)).toBeTruthy();
    },
  );
});
