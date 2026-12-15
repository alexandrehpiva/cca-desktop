// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WithConfirmation } from "../src/features/accounts";
import { SettingsScreen } from "../src/features/settings";
import { createSettingsDemo } from "../src/features/settings/demo";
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

/** O lado nativo é o das fixtures (demo.ts), com um registro do que foi pedido a ele e uma troca opcional de respostas. */
function show(
  state: string | null = null,
  locale: Locale = Locale.En,
  override?: (command: string, args: Record<string, unknown> | undefined) => unknown,
) {
  const demo = createSettingsDemo(state);
  const calls: Call[] = [];
  const invoke: NativeInvoke = async (command, args) => {
    calls.push({ command, args });
    const forced = override?.(command, args);
    if (forced instanceof Error) throw { code: "timed-out", detail: null, ccaCode: null };
    return forced !== undefined ? forced : demo.invoke(command, args);
  };
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => undefined }));
  const settings = createSettingsPort(accounts, invoke);
  const insights = createInsightsPort(invoke);
  const notifications = createNotificationsPort(invoke);
  const autoSwap = createAutoSwapPort(invoke);
  const utils = render(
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
  const writes = () =>
    calls
      .filter((call) => call.command === "account_session_start")
      .map((call) => call.args?.operation as { kind: string; key: string; value: string });
  return { ...utils, calls, writes };
}

const section = async (locale: Locale = Locale.En) =>
  screen.findByRole("heading", {
    name: locale === Locale.En ? "Where notices go" : "Para onde vão os avisos",
  });
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const click = (name: string | RegExp, role = "button") => fireEvent.click(screen.getByRole(role, { name }));

beforeEach(() => {
  window.localStorage.clear();
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

describe("Where notices go (AC-56)", () => {
  it("given a cca that offers the notice settings, when Settings opens, then the section shows in English and in Portuguese", async () => {
    show();
    expect(await section()).toBeTruthy();
    cleanup();

    show(null, Locale.PtBr);
    expect(await section(Locale.PtBr)).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Automático" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar aviso de teste" })).toBeTruthy();
  });

  it("given an old cca without the notice settings, when Settings opens, then the section is hidden and asks to update cca", async () => {
    show("no-notify");

    expect(await screen.findByText(/Update cca to choose a notice program/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Where notices go" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send a test notice" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Notices from cca" })).toBeTruthy();
  });

  it("given the default channel, when another channel is chosen and saved, then only that setting is written", async () => {
    const { writes } = show();
    await section();
    expect((screen.getByRole("radio", { name: "Automatic" }) as HTMLInputElement).checked).toBe(true);

    click("WhatsApp", "radio");
    click("Save changes");

    await screen.findByText("Settings saved.");
    expect(writes()).toEqual([{ kind: "settings-set", key: "notify.channel", value: "whatsapp" }]);
  });

  it("given a notice kind, when its switch is turned off and saved, then that kind is written as off", async () => {
    const { writes } = show();
    await section();

    click(/A swap was made/, "switch");
    click("Save changes");

    await screen.findByText("Settings saved.");
    expect(writes()).toEqual([{ kind: "settings-set", key: "notify.kinds.swap", value: "false" }]);
  });

  it("given the question window time, when a value outside 5 to 600 is typed, then the field points at it and nothing is written", async () => {
    const { writes } = show();
    await section();

    type(screen.getByLabelText(/How long the question window waits/), "3");
    click("Save changes");

    expect(await screen.findByText("Use 5 or more.")).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("given the question window time, when 90 is typed and saved, then it is written", async () => {
    const { writes } = show();
    await section();

    type(screen.getByLabelText(/How long the question window waits/), "90");
    click("Save changes");

    await screen.findByText("Settings saved.");
    expect(writes()).toEqual([{ kind: "settings-set", key: "notify.dialogTimeoutSeconds", value: "90" }]);
  });

  it("given the automatic channel and no program, when the section loads, then it says through which channel a notice would go and why not WhatsApp", async () => {
    show();

    expect(await screen.findByText("The system notification.")).toBeTruthy();
    expect(screen.getByText(/WhatsApp is not connected\./)).toBeTruthy();
    expect(screen.queryByText(/not-connected/)).toBeNull();
  });

  it("given WhatsApp is connected, when the section loads, then the notice would go through WhatsApp", async () => {
    show("whatsapp-ready");

    expect(await screen.findByText("WhatsApp.")).toBeTruthy();
  });

  it("given a saved program, when the section loads, then the program comes first and its fields are filled in", async () => {
    show("custom-command");

    expect(await screen.findByText("Your program.")).toBeTruthy();
    expect((screen.getByLabelText("Program") as HTMLInputElement).value).toBe("/usr/local/bin/send-notice");
    expect((screen.getByLabelText("Arguments") as HTMLTextAreaElement).value).toBe("--topic\naccounts");
  });

  it("given a program and the system channel chosen, when the section shows, then it says the program is not used", async () => {
    show("custom-command");
    await section();
    click("System", "radio");

    expect(screen.getAllByText(/used only when the channel is Automatic/).length).toBeGreaterThan(0);
  });

  it("given a program, when it is saved, then the confirmation shows the program and arguments and Confirm saves it", async () => {
    const { writes } = show();
    await section();

    type(screen.getByLabelText("Program"), "/usr/local/bin/send-notice");
    type(screen.getByLabelText("Arguments"), "--topic\naccounts");
    click("Save program");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Program: "\/usr\/local\/bin\/send-notice"/)).toBeTruthy();
    expect(within(dialog).getByText(/Arguments: "--topic" "accounts"/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Program saved.")).toBeTruthy();
    expect(writes()).toEqual([
      {
        kind: "settings-set",
        key: "notify.command",
        value: '["/usr/local/bin/send-notice","--topic","accounts"]',
      },
    ]);
    expect(screen.getByRole("button", { name: "Remove program" })).toBeTruthy();
  });

  it("given the confirmation is cancelled, when a program was being saved, then it says nothing changed and no program is kept", async () => {
    show();
    await section();
    type(screen.getByLabelText("Program"), "/usr/local/bin/send-notice");
    click("Save program");

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("You did not allow it, so nothing changed.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove program" })).toBeNull();
  });

  it("given a saved program, when it is removed, then no confirmation is asked and the program goes away", async () => {
    const { writes } = show("custom-command");
    await screen.findByText("Your program.");

    click("Remove program");

    expect(await screen.findByText(/Program removed/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toEqual([{ kind: "settings-set", key: "notify.command", value: "null" }]);
    expect((screen.getByLabelText("Program") as HTMLInputElement).value).toBe("");
    await waitFor(() => expect(screen.getByText("The system notification.")).toBeTruthy());
  });

  it("given a program that does not exist, when it is saved, then the reason is shown in plain words and nothing is asked", async () => {
    show();
    await section();
    type(screen.getByLabelText("Program"), "/opt/missing-tool");

    click("Save program");

    expect(await screen.findByText("This program does not exist or cannot be run.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("given a relative path, when it is saved, then the field explains to use the full path", async () => {
    show();
    await section();
    type(screen.getByLabelText("Program"), "bin/send");

    click("Save program");

    expect(await screen.findByText(/Use the full path of the program/)).toBeTruthy();
  });

  it("given no program typed, when Save program is pressed, then the field asks for it", async () => {
    const { writes } = show();
    await section();

    click("Save program");

    expect(await screen.findByText("Enter the program.")).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("given the example, when it is opened, then it uses a made-up program and links to nothing", async () => {
    const { container } = show();
    await section();

    fireEvent.click(screen.getByText("Example"));

    expect(screen.getByText(/Program: \/usr\/local\/bin\/send-notice/)).toBeTruthy();
    expect(container.querySelector(".settings-example a")).toBeNull();
  });

  it.each([
    ["the system", null, "Delivered by the system notification."],
    ["WhatsApp", "whatsapp-ready", "Delivered by WhatsApp."],
    ["the program", "custom-command", "Delivered by your program."],
    ["nothing", "test-fails", "Not delivered: it only stayed in the log."],
  ])(
    "given a test notice that goes through %s, when it is sent, then the result is said in words",
    async (_label, state, expected) => {
      show(state);
      await section();

      click("Send a test notice");

      expect(await screen.findByText(expected)).toBeTruthy();
    },
  );

  it("given a program that fails, when the test notice is sent, then it says the program failed", async () => {
    show("test-fails");
    await section();
    type(screen.getByLabelText("Program"), "/usr/local/bin/send-notice");
    click("Save program");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm" }));
    await screen.findByText("Program saved.");

    click("Send a test notice");

    expect(await screen.findByText(/The program failed/)).toBeTruthy();
  });

  it("given the test is running, when the button is read, then it shows the loading state", async () => {
    show();
    await section();

    click("Send a test notice");

    expect(await screen.findByRole("button", { name: "Sending the test notice" })).toBeTruthy();
    await screen.findByText("Delivered by the system notification.");
  });

  it("given the test cannot run, when it is sent, then an error is shown and the button is back", async () => {
    show(null, Locale.En, (command, args) =>
      command === "cca_read" && args?.reading === "notify-test" ? new Error("down") : undefined,
    );
    await section();

    click("Send a test notice");

    expect(await screen.findByText(/Could not send the test right now/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send a test notice" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("given unsaved changes to the channel, when the section shows, then the test button waits for them to be saved", async () => {
    show();
    await section();

    click("WhatsApp", "radio");

    expect((screen.getByRole("button", { name: "Send a test notice" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText(/Save your changes before testing/)).toBeTruthy();
  });

  it("given the two notice sections, when Settings opens, then the app's system notifications are clearly a different section", async () => {
    show();
    await section();

    expect(await screen.findByRole("heading", { name: "This app's system notifications" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Where notices go" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Notices from this app" })).toBeNull();
  });
});
