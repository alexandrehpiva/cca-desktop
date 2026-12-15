// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/app/App";
import { SECTIONS } from "../src/app/sections";
import { Locale } from "../src/i18n";

const appCss = readFileSync("src/app/app.css", "utf8");
const statusCss = readFileSync("src/features/status/status.css", "utf8");
const accountsCss = readFileSync("src/features/accounts/accounts.css", "utf8");

/** Corpo da primeira regra cujo seletor é exatamente `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&");
  const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css);
  if (match === null) throw new Error(`rule not found: ${selector}`);
  return match[1] ?? "";
}

beforeEach(() => {
  window.location.hash = "";
  window.localStorage.clear();
});
afterEach(cleanup);

describe("scrolling (AC-33)", () => {
  it("given any section, when it renders, then its view sits inside the single scrollable main area", () => {
    for (const { id } of SECTIONS) {
      window.location.hash = `#/${id}`;
      render(createElement(App, { locale: Locale.PtBr }));

      const main = screen.getByRole("main");
      expect(main.classList.contains("content")).toBe(true);
      expect(main.querySelector(".content__inner")).not.toBeNull();
      cleanup();
    }
  });

  it("given the window layout, when the content grows, then the app row is capped to the window and only the content scrolls", () => {
    expect(rule(appCss, ".app")).toMatch(/grid-template-rows:\s*minmax\(0,\s*1fr\)/);
    expect(rule(appCss, ".workspace")).toMatch(/min-height:\s*0/);
    expect(rule(appCss, ".content")).toMatch(/overflow-y:\s*auto/);
    expect(rule(appCss, ".content")).toMatch(/min-height:\s*0/);
    expect(rule(appCss, "body")).toMatch(/overflow:\s*hidden/);
  });
});

describe("account cards layout (AC-34)", () => {
  it("given the cards grid, when the area is wide, then it has at most two equal columns and stretches each row", () => {
    expect(rule(statusCss, ".status-grid")).toMatch(/align-items:\s*stretch/);
    const wide = /@container \(min-width: [\d.]+rem\)\s*\{\s*\.status-grid\s*\{([^}]*)\}/.exec(statusCss);
    expect(wide?.[1]).toMatch(/repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(statusCss).not.toMatch(/repeat\(auto-(fill|fit)/);
  });

  it("given a card, when it renders, then its footer is pushed down and the rings and buttons never stack", () => {
    expect(rule(statusCss, ".status-card")).toMatch(/flex-direction:\s*column/);
    expect(rule(statusCss, ".status-card > .accounts-actions")).toMatch(/margin-top:\s*auto/);
    expect(rule(statusCss, ".status-card__rings")).toMatch(/repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(rule(accountsCss, ".accounts-actions")).toMatch(/flex-wrap:\s*nowrap/);
  });
});
