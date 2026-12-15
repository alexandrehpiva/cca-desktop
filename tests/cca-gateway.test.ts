import { describe, expect, it } from "vitest";
import full from "../contracts/fixtures/status.v1.json" with { type: "json" };
import usage from "../contracts/fixtures/usage.v1.json" with { type: "json" };
import { CcaErrorCode } from "../src/contracts/errors";
import { CcaFeature, createCcaGateway, offers, toCcaError } from "../src/platform/cca";

type Call = { command: string; args: Record<string, unknown> | undefined };

function gatewayAnswering(answer: () => unknown) {
  const calls: Call[] = [];
  const gateway = createCcaGateway(async (command, args) => {
    calls.push({ command, args });
    const value = answer();
    if (value instanceof Error) throw value.cause;
    return value;
  });
  return { gateway, calls };
}

const rejects = (payload: unknown) => new Error("rejected", { cause: payload });

describe("cca gateway", () => {
  it("given the native layer answers with the status fixture, when read, then returns the validated report", async () => {
    const { gateway, calls } = gatewayAnswering(() => full);

    const result = await gateway.readStatus({ live: true });

    expect(calls).toEqual([{ command: "cca_status", args: { live: true } }]);
    expect(result.ok && result.value.slot?.activeAccountId).toBe("work-a");
  });

  it("given an answer that breaks the contract, when read, then it is bad-output and nothing is invented", async () => {
    const { gateway } = gatewayAnswering(() => ({ ...full, version: 2 }));

    const result = await gateway.readStatus({ live: false });

    expect(result).toEqual({
      ok: false,
      error: { code: CcaErrorCode.BadOutput, detail: null, ccaCode: null },
    });
  });

  it("given cca refuses, when read, then the typed error and its refusal code reach the screen", async () => {
    const refusal = { code: "command-failed", detail: "Login written 1 min ago", ccaCode: "recent-write" };
    const { gateway } = gatewayAnswering(() => rejects(refusal));

    const result = await gateway.readStatus({ live: false });

    expect(result).toEqual({ ok: false, error: refusal });
  });

  it("given a rejection that is not a typed error, when converted, then no unknown text is passed on", () => {
    expect(toCcaError("some raw string with owner@example.com")).toEqual({
      code: CcaErrorCode.BadOutput,
      detail: null,
      ccaCode: null,
    });
  });

  it("given an old cca, when probed, then it is legacy and offers nothing beyond reading", async () => {
    const { gateway } = gatewayAnswering(() => ({ kind: "legacy" }));

    const result = await gateway.probeCompatibility();

    expect(result.ok && offers(result.value, CcaFeature.AccountEvents)).toBe(false);
  });

  it("given a current cca, when probed, then lists the features it offers", async () => {
    const { gateway } = gatewayAnswering(() => ({
      kind: "current",
      ccaVersion: "0.6.0",
      features: ["usage-tokens"],
    }));

    const result = await gateway.probeCompatibility();

    expect(result.ok && offers(result.value, CcaFeature.UsageTokens)).toBe(true);
    expect(result.ok && offers(result.value, CcaFeature.AccountEvents)).toBe(false);
  });

  it("given the person chooses a distribution, when saved, then only that choice is sent and nothing is executed by the screen", async () => {
    const { gateway, calls } = gatewayAnswering(() => null);

    const result = await gateway.chooseEnvironment({ executable: null, distribution: "Ubuntu" });

    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      { command: "cca_choose_environment", args: { executable: null, distribution: "Ubuntu" } },
    ]);
  });

  it("given the Windows listing, when read, then returns the distribution names", async () => {
    const { gateway } = gatewayAnswering(() => ["Ubuntu", "Debian"]);

    const result = await gateway.listDistributions();

    expect(result.ok && result.value).toEqual(["Ubuntu", "Debian"]);
  });
});

describe("cca gateway: usage", () => {
  it("given the usage fixture, when read for a period, then asks the native layer for it and returns the validated report", async () => {
    const { gateway, calls } = gatewayAnswering(() => usage);

    const result = await gateway.readUsage({ from: "2026-12-01", to: "2026-12-14" });

    expect(calls).toEqual([
      { command: "cca_usage_tokens", args: { from: "2026-12-01", to: "2026-12-14", refresh: true } },
    ]);
    expect(result.ok && result.value.buckets.length).toBeGreaterThan(0);
  });

  it("given a cca without the usage command, when read, then the typed unsupported error reaches the screen", async () => {
    const refusal = {
      code: "cca-version-unsupported",
      detail: "missing feature: usage-tokens",
      ccaCode: null,
    };
    const { gateway } = gatewayAnswering(() => rejects(refusal));

    const result = await gateway.readUsage({ from: "2026-12-01", to: "2026-12-14", refresh: false });

    expect(result).toEqual({ ok: false, error: refusal });
  });

  it("given a report that is not the contract, when read, then it is bad-output", async () => {
    const { gateway } = gatewayAnswering(() => ({ ...usage, buckets: [{ day: "x" }] }));

    const result = await gateway.readUsage({ from: "2026-12-01", to: "2026-12-14" });

    expect(result.ok).toBe(false);
  });
});
