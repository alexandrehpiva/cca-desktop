// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/app/App";
import { Locale, messagesFor } from "../src/i18n";

beforeEach(() => {
  window.location.hash = "";
  window.localStorage.clear();
});
afterEach(cleanup);

describe("app shell", () => {
  it("given the Portuguese locale, when the app renders, then the accounts section shows an empty state with no numbers", () => {
    render(createElement(App, { locale: Locale.PtBr }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Contas");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Nenhuma conta para mostrar");
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("given the English locale, when each navigation link is followed, then the section title and the current page follow", () => {
    render(createElement(App, { locale: Locale.En }));
    const nav = messagesFor(Locale.En).nav;

    for (const name of [nav.usage, nav.history, nav.settings, nav.accounts]) {
      const href = screen.getByRole("link", { name }).getAttribute("href") ?? "";
      act(() => {
        window.location.hash = href;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(name);
      expect(screen.getByRole("link", { name }).getAttribute("aria-current")).toBe("page");
    }
  });

  it("given a section view from a feature, when it is provided, then it replaces the empty state", () => {
    render(
      createElement(App, {
        locale: Locale.En,
        views: { accounts: createElement("p", null, "feature view") },
      }),
    );

    expect(screen.getByText("feature view")).toBeDefined();
    expect(screen.queryByText("No accounts to show")).toBeNull();
  });

  it("given the assistant is closed, when the toggle is used, then the panel opens and closes and the toggle says which", () => {
    render(createElement(App, { locale: Locale.En }));

    fireEvent.click(screen.getByRole("button", { name: "Open the assistant" }));
    expect(screen.getByRole("complementary", { name: "Assistant" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Close the assistant", pressed: true })).toBeDefined();

    fireEvent.click(screen.getAllByRole("button", { name: "Close the assistant" })[0] as HTMLElement);
    expect(screen.queryByRole("complementary", { name: "Assistant" })).toBeNull();
  });

  it("given no assistant connection, when the panel opens, then the message field is off and says why", () => {
    render(createElement(App, { locale: Locale.En }));
    fireEvent.click(screen.getByRole("button", { name: "Open the assistant" }));

    const field = screen.getByLabelText("Message to the assistant") as HTMLTextAreaElement;
    expect(field.disabled).toBe(true);
    expect(screen.getByText("The assistant is not available right now.")).toBeDefined();
  });

  it("given an assistant connection, when a message is sent with Enter, then it is delivered trimmed and the field clears", () => {
    const sent: string[] = [];
    render(
      createElement(App, { locale: Locale.En, assistant: { onSend: (text: string) => sent.push(text) } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open the assistant" }));
    const field = screen.getByLabelText("Message to the assistant") as HTMLTextAreaElement;

    fireEvent.change(field, { target: { value: "  how much is left?  " } });
    fireEvent.keyDown(field, { key: "Enter" });

    expect(sent).toEqual(["how much is left?"]);
    expect(field.value).toBe("");
  });

  it("given the theme control, when Dark is chosen, then the window theme is dark and the choice is kept", () => {
    render(createElement(App, { locale: Locale.En }));

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("cca.theme")).toBe("dark");
  });
});
