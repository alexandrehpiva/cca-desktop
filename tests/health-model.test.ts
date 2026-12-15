import { describe, expect, it } from "vitest";
import autoRunning from "../contracts/fixtures/auto-status-running.v1.json" with { type: "json" };
import guardFree from "../contracts/fixtures/guard-status-free.v1.json" with { type: "json" };
import guardPaused from "../contracts/fixtures/guard-status-paused.v1.json" with { type: "json" };
import routerDown from "../contracts/fixtures/router-status-down.v1.json" with { type: "json" };
import routerUp from "../contracts/fixtures/router-status-up.v1.json" with { type: "json" };
import { CcaErrorCode } from "../src/contracts/errors";
import { autoStatusSchema, guardStatusSchema, routerStatusSchema } from "../src/contracts/health";
import { healthEn } from "../src/features/health/i18n.en";
import { healthPtBR } from "../src/features/health/i18n.pt-BR";
import { describeHealth, HealthReason, HealthState, needsAttention } from "../src/features/health/model";
import { historyEn } from "../src/features/history/i18n.en";
import { historyPtBR } from "../src/features/history/i18n.pt-BR";
import { settingsEn } from "../src/features/settings/i18n.en";
import { settingsPtBR } from "../src/features/settings/i18n.pt-BR";

const ok = <T>(value: T) => ({ ok: true as const, value });
const broken = { ok: false as const, error: { code: CcaErrorCode.TimedOut, detail: null, ccaCode: null } };

describe("health summary (AC-16)", () => {
  it("given a schedule and a router running and a guard never used, when described, then nothing asks for attention", () => {
    const items = describeHealth({
      schedule: ok(autoStatusSchema.parse(autoRunning)),
      guard: ok(guardStatusSchema.parse(guardFree)),
      router: ok(routerStatusSchema.parse(routerUp)),
    });

    expect(items).toHaveLength(3);
    expect(items.map((item) => item.state)).toEqual([
      HealthState.Running,
      HealthState.Off,
      HealthState.Running,
    ]);
    expect(items[1]?.reason).toBe(HealthReason.GuardNeverChecked);
    expect(needsAttention(items)).toBe(false);
  });

  it("given a paused guard and a stopped router, when described, then the reason and the way back are named", () => {
    const items = describeHealth({
      schedule: ok(autoStatusSchema.parse(autoRunning)),
      guard: ok(guardStatusSchema.parse(guardPaused)),
      router: ok(routerStatusSchema.parse({ ...routerDown, settingsPointsToRouter: true })),
    });

    expect(items[1]?.state).toBe(HealthState.Paused);
    expect(items[1]?.reason).toBe(HealthReason.GuardPausedMarkMissing);
    expect(items[2]?.state).toBe(HealthState.Stopped);
    expect(items[2]?.reactivates).toBe("router");
    expect(needsAttention(items)).toBe(true);
  });

  it("given one reading that fails, when described, then only that item has no reading", () => {
    const items = describeHealth({
      schedule: broken,
      guard: ok(guardStatusSchema.parse(guardFree)),
      router: ok(routerStatusSchema.parse(routerUp)),
    });

    expect(items[0]?.state).toBe(HealthState.Unknown);
    expect(items[0]?.reason).toBe(HealthReason.ReadFailed);
    expect(items[2]?.state).toBe(HealthState.Running);
    expect(needsAttention(items)).toBe(false);
  });
});

const shape = (value: unknown): unknown =>
  typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
    : typeof value;

describe("feature catalogs", () => {
  it.each([
    ["health", healthEn, healthPtBR],
    ["settings", settingsEn, settingsPtBR],
    ["history", historyEn, historyPtBR],
  ])("given the %s catalogs, when compared, then both languages have the same keys", (_name, en, pt) => {
    expect(shape(pt)).toEqual(shape(en));
  });
});
