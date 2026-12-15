import { describe, expect, it } from "vitest";
import capabilities from "../contracts/fixtures/app-capabilities.v1.json" with { type: "json" };
import uiAdd from "../contracts/fixtures/app-ui-add.v1.json" with { type: "json" };
import uiSwap from "../contracts/fixtures/app-ui-swap.v1.json" with { type: "json" };
import { sessionEndSchema, sessionEventSchema, swapResultSchema } from "../src/contracts/accounts";
import { CcaFeature } from "../src/platform/cca";

describe("account session contract", () => {
  it("given the events the native side sends for a swap, when parsed, then every one is understood", () => {
    const events = uiSwap.map((event) => sessionEventSchema.parse(event));

    expect(events.map((event) => event.kind)).toEqual(["confirm-required", "confirmed"]);
  });

  it("given the events of an account being added, when parsed, then every step of the sign-in is understood and none carries a nonce or a code", () => {
    const events = uiAdd.map((event) => sessionEventSchema.parse(event));

    expect(events.map((event) => event.kind)).toEqual([
      "confirm-required",
      "confirmed",
      "started",
      "browser-url",
      "code-required",
      "code-received",
      "measurement-login",
      "browser-url",
      "stored",
    ]);
    expect(JSON.stringify(uiAdd)).not.toMatch(/nonce|"value"/);
  });

  it("given an event the screen does not know, when parsed, then it is rejected, not guessed", () => {
    expect(sessionEventSchema.safeParse({ kind: "something-new" }).success).toBe(false);
  });

  it.each([
    [{ status: "completed", result: { outcome: "committed" } }],
    [{ status: "failed", ccaCode: "recent-write", reason: null, message: "x" }],
    [{ status: "cancelled" }],
    [{ status: "timed-out" }],
  ])("given the end %j of a session, when parsed, then it is valid", (end) => {
    expect(sessionEndSchema.safeParse(end).success).toBe(true);
  });

  it("given the result of a swap with the words of the cca journal, when parsed, then the outcome is kept", () => {
    const result = swapResultSchema.parse({
      outcome: "rolled_back",
      from: "work-a",
      to: "work-b",
      journalId: null,
      messages: [],
    });

    expect(result.outcome).toBe("rolled_back");
  });

  it("given the capabilities of the cca with the app protocol, when compared, then it offers every function the screen asks for", () => {
    for (const feature of Object.values(CcaFeature)) {
      expect(capabilities.features).toContain(feature);
    }
  });
});
