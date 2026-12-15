import { describe, expect, it } from "vitest";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { statusEn } from "../src/features/status/i18n.en";
import { statusPtBR } from "../src/features/status/i18n.pt-BR";
import { countText, statusMessagesFor } from "../src/features/status/messages";
import { Locale } from "../src/i18n";
import { createCcaGateway } from "../src/platform/cca";
import { createPanelGateway } from "../src/platform/panel";
import { createStartupGateway } from "../src/platform/startup";

describe("startup gateway", () => {
  it("given the native side confirms, when read and changed, then the confirmed value comes back", async () => {
    const gateway = createStartupGateway(createFixtureInvoke("?delay=0"));

    expect(await gateway.isEnabled()).toEqual({ ok: true, enabled: false });
    expect(await gateway.setEnabled(true)).toEqual({ ok: true, enabled: true });
    expect(await gateway.isEnabled()).toEqual({ ok: true, enabled: true });
  });

  it("given the native side rejects or answers something else, when asked, then it is a failure", async () => {
    const rejecting = createStartupGateway(async () => {
      throw "startup-unavailable";
    });
    const odd = createStartupGateway(async () => "yes");

    expect(await rejecting.setEnabled(true)).toEqual({ ok: false });
    expect(await odd.isEnabled()).toEqual({ ok: false });
  });
});

describe("panel gateway", () => {
  it("given the native side opens the window, when asked, then it is true; any failure is false", async () => {
    expect(await createPanelGateway(async () => true).openMainWindow()).toBe(true);
    expect(await createPanelGateway(async () => false).openMainWindow()).toBe(false);
    expect(
      await createPanelGateway(async () => {
        throw new Error("no window");
      }).openMainWindow(),
    ).toBe(false);
  });
});

describe("development fixture", () => {
  it("given the sample native side, when read through the real gateway, then the report passes the contract in every variant", async () => {
    for (const variant of ["states", "single", "empty"]) {
      const gateway = createCcaGateway(createFixtureInvoke(`?fixture=${variant}&delay=0`));
      const result = await gateway.readStatus({ live: true });
      expect(result.ok).toBe(true);
    }
  });

  it("given the error variant, when read, then cca-not-installed reaches the screen", async () => {
    const gateway = createCcaGateway(createFixtureInvoke("?fixture=error"));

    const result = await gateway.readStatus({ live: false });

    expect(result.ok === false && result.error.code).toBe("cca-not-installed");
  });
});

describe("status texts", () => {
  const flatten = (node: object, prefix = ""): [string, string][] =>
    Object.entries(node).flatMap(([key, value]) =>
      typeof value === "string" ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
    );

  it("given both languages, when compared, then they have the same keys and no empty text", () => {
    const english = flatten(statusEn);
    const portuguese = flatten(statusPtBR);

    expect(portuguese.map(([key]) => key)).toEqual(english.map(([key]) => key));
    expect([...english, ...portuguese].every(([, text]) => text.trim() !== "")).toBe(true);
  });

  it("given every error code of the client, when listed, then each has a text in both languages", () => {
    const codes = [
      "cca-not-installed",
      "cca-version-unsupported",
      "environment-unavailable",
      "timed-out",
      "cancelled",
      "command-failed",
      "bad-output",
    ];
    for (const code of codes) {
      expect(Object.keys(statusEn.errors)).toContain(code);
      expect(Object.keys(statusPtBR.errors)).toContain(code);
    }
  });

  it("given a count, when written, then the plural follows the language", () => {
    expect(countText(statusMessagesFor(Locale.En), Locale.En, 1)).toBe("1 account");
    expect(countText(statusMessagesFor(Locale.En), Locale.En, 3)).toBe("3 accounts");
    expect(countText(statusMessagesFor(Locale.PtBr), Locale.PtBr, 2)).toBe("2 contas");
  });

  it("given the product texts, when scanned, then none mentions commands, files or internals", () => {
    const all = [...flatten(statusEn), ...flatten(statusPtBR)].map(([, text]) => text).join("\n");

    expect(all).not.toMatch(/--live|cca status|\.json|LaunchAgent|Keychain|~\//);
  });
});
