import { describe, expect, it } from "vitest";
import full from "../contracts/fixtures/status.v1.json" with { type: "json" };
import withSlack from "../contracts/fixtures/status-effective-slack.v1.json" with { type: "json" };
import empty from "../contracts/fixtures/status-empty.v1.json" with { type: "json" };
import usageFixture from "../contracts/fixtures/usage.v1.json" with { type: "json" };
import usageEmpty from "../contracts/fixtures/usage-empty.v1.json" with { type: "json" };
import { statusReportSchema } from "../src/contracts/status";
import { usageReportSchema } from "../src/contracts/usage";

describe("status contract", () => {
  it("given the fixture of cca status, when parsed, then keeps the active account and every account", () => {
    const report = statusReportSchema.parse(full);

    expect(report.slot?.activeAccountId).toBe("work-a");
    expect(report.accounts.map((account) => account.id)).toEqual(["work-a", "work-b", "personal"]);
    expect(report.accounts[1]?.usage.blockedUntil).toBe("2026-01-10T15:00:00.000Z");
  });

  it("given a cca that reports the effective headroom, when parsed, then each account keeps it, and null when it has no measure", () => {
    const report = statusReportSchema.parse(withSlack);

    expect(report.accounts[0]?.usage.effectiveSlack).toEqual({
      percent: 58,
      points: 58,
      bottleneck: "five-hour",
    });
    expect(report.accounts[1]?.usage.effectiveSlack?.percent).toBe(0);
    expect(report.accounts[2]?.usage.effectiveSlack).toBeNull();
  });

  it("given the fixture of an older cca without the effective headroom, when parsed, then the field is simply absent", () => {
    const report = statusReportSchema.parse(full);

    expect(report.accounts[0]?.usage.effectiveSlack).toBeUndefined();
  });

  it("given a machine with no accounts, when parsed, then the report is valid and empty", () => {
    expect(statusReportSchema.parse(empty).accounts).toEqual([]);
  });

  it("given an unknown report version, when parsed, then it is rejected", () => {
    expect(statusReportSchema.safeParse({ ...full, version: 2 }).success).toBe(false);
  });
});

describe("usage contract", () => {
  it("given the fixture of cca usage tokens, when parsed, then keeps the attribution, the scan and every bucket", () => {
    const report = usageReportSchema.parse(usageFixture);

    expect(report.attribution.unknown.tokens).toBeGreaterThan(0);
    expect(report.scan.refreshed).toBe(true);
    expect(report.buckets.some((bucket) => bucket.accountId === null)).toBe(true);
    expect(report.buckets.some((bucket) => bucket.fast && bucket.inferenceGeo === "us")).toBe(true);
  });

  it("given a machine with no history, when parsed, then the report is valid and empty", () => {
    const report = usageReportSchema.parse(usageEmpty);

    expect(report.buckets).toEqual([]);
    expect(report.coveredSince).toBeNull();
  });

  it("given an unknown report version, when parsed, then it is rejected", () => {
    expect(usageReportSchema.safeParse({ ...usageFixture, version: 2 }).success).toBe(false);
  });
});
