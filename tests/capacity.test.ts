import { describe, expect, it } from "vitest";
import { AccountState } from "../src/contracts/status";
import { SampleVariant, sampleReport } from "../src/dev/statusSample";
import { CapacityKind, computeCapacity, SpareSource } from "../src/features/status/capacity";
import { type AccountReading, readAccounts } from "../src/features/status/model";

const NOW = new Date("2026-03-02T12:00:00.000Z");

function reading(
  id: string,
  five: number | null,
  week: number | null,
  state: AccountState = AccountState.Available,
  slack?: number | null,
): AccountReading {
  const windowOf = (percent: number | null) =>
    percent === null ? null : { percent, resetsAt: null, renewed: false };
  return {
    id,
    name: id,
    accountClass: "work",
    state,
    active: false,
    fiveHour: windowOf(five),
    weekly: windowOf(week),
    blockedUntil: null,
    excludedFromAuto: false,
    ageMinutes: null,
    ...(slack === undefined ? {} : { effectiveSlackPercent: slack }),
  };
}

describe("capacity total", () => {
  it("given the four measured accounts of the decided example, when computed, then the spares come from the swap rule and the total is their average", () => {
    const readings = readAccounts(sampleReport(NOW, SampleVariant.Total), NOW);

    const result = computeCapacity(readings);

    // Semana quase cheia pesa mais que a janela de 5 h livre: Conta 2 (semana a 99%) sobra 1%; Conta 4 (semana a 76%)
    // ainda tem semana para a janela de 5 h inteira, então sobra 100%
    expect(result.rows.map((row) => row.spare)).toEqual([100, 1, 2, 100]);
    expect(result.rows.every((row) => row.spareSource === SpareSource.Reported)).toBe(true);
    expect(result.total).toBeCloseTo(50.75, 10);
    expect(result.counted).toBe(4);
    expect(result.accounts).toBe(4);
    expect(result.estimated).toBe(false);
  });

  it("given the 5 hour window free and the week at 99%, when computed, then the account has about 1% left and not the average of the two free values", () => {
    const [row] = computeCapacity([reading("a", 0, 99, AccountState.Available, 1)]).rows;

    expect(row).toMatchObject({
      fiveHourFree: 100,
      weeklyFree: 1,
      spare: 1,
      kind: CapacityKind.Counted,
      spareSource: SpareSource.Reported,
    });
  });

  it("given both windows with room, when computed, then free is 100 minus used and the spare is the one reported", () => {
    const [row] = computeCapacity([reading("a", 20, 10, AccountState.Available, 80)]).rows;

    expect(row).toMatchObject({ fiveHourFree: 80, weeklyFree: 90, spare: 80, kind: CapacityKind.Counted });
  });

  it.each([
    ["the 5 hour window", 100, 10],
    ["the weekly window", 10, 100],
    ["both windows", 100, 100],
  ])(
    "given %s used up, when computed, then the spare is zero and the account still counts",
    (_name, five, week) => {
      const result = computeCapacity([
        reading("a", five, week, AccountState.Available, 0),
        reading("b", 0, 0, AccountState.Available, 100),
      ]);

      expect(result.rows[0]).toMatchObject({ spare: 0, kind: CapacityKind.Exhausted });
      expect(result.total).toBe(50);
      expect(result.counted).toBe(2);
    },
  );

  it("given a blocked account at 100%, when computed, then it counts with zero, not as a missing number", () => {
    const [row] = computeCapacity([reading("a", 100, 61, AccountState.Blocked, 0)]).rows;

    expect(row).toMatchObject({ spare: 0, kind: CapacityKind.Exhausted, state: AccountState.Blocked });
  });

  it.each([
    ["no reading at all", null, null],
    ["only the 5 hour window", 20, null],
    ["only the weekly window", null, 20],
  ])(
    "given an account with %s, when computed, then it has no number and stays out of the average",
    (_name, five, week) => {
      const result = computeCapacity([
        reading("a", five, week, AccountState.Unmeasured, null),
        reading("b", 0, 50, AccountState.Available, 50),
      ]);

      expect(result.rows[0]).toMatchObject({ spare: null, kind: CapacityKind.Unmeasured, spareSource: null });
      expect(result.total).toBe(50);
      expect(result.counted).toBe(1);
      expect(result.accounts).toBe(2);
    },
  );

  it("given the same four accounts from an old cca without the reported spare, when computed, then the tightest free window stands in and the total says it is an estimate", () => {
    const readings = readAccounts(sampleReport(NOW, SampleVariant.TotalLegacy), NOW);

    const result = computeCapacity(readings);

    expect(result.rows.map((row) => row.spare)).toEqual([67, 1, 2, 24]);
    expect(result.rows.every((row) => row.spareSource === SpareSource.Estimated)).toBe(true);
    expect(result.total).toBeCloseTo(23.5, 10);
    expect(result.estimated).toBe(true);
  });

  it.each([
    ["the 5 hour window used up", 100, 10, 0],
    ["the weekly window used up", 10, 100, 0],
    ["both free", 20, 10, 80],
  ])(
    "given an old cca and %s, when computed, then the spare is the smaller of the two free values",
    (_name, five, week, expected) => {
      const [row] = computeCapacity([reading("a", five, week)]).rows;

      expect(row?.spare).toBe(expected);
      expect(row?.spareSource).toBe(SpareSource.Estimated);
    },
  );

  it("given an old cca and an account missing one window, when computed, then it has no number", () => {
    const result = computeCapacity([reading("a", 20, null, AccountState.Unmeasured)]);

    expect(result.rows[0]).toMatchObject({ spare: null, kind: CapacityKind.Unmeasured });
    expect(result.estimated).toBe(false);
  });

  it("given the states sample with three accounts without reading, when computed, then only the two measured ones count", () => {
    const result = computeCapacity(readAccounts(sampleReport(NOW), NOW));

    expect(result.counted).toBe(2);
    expect(result.accounts).toBe(5);
    expect(result.rows.filter((row) => row.spare === null)).toHaveLength(3);
    // Conta A: 5 h a 42% (livre 58) e semana folgada -> 58; Conta B: bloqueada -> 0
    expect(result.total).toBeCloseTo(29, 10);
  });

  it("given a single account, when computed, then the total is its own spare", () => {
    const result = computeCapacity(readAccounts(sampleReport(NOW, SampleVariant.Single), NOW));

    expect(result.total).toBe(result.rows[0]?.spare);
    expect(result.counted).toBe(1);
  });

  it("given an empty list, when computed, then there is no total and nothing counted", () => {
    expect(computeCapacity([])).toEqual({ rows: [], total: null, counted: 0, accounts: 0, estimated: false });
  });

  it("given no account with a reading, when computed, then the total is missing instead of zero", () => {
    const result = computeCapacity([reading("a", null, null, AccountState.NoLogin, null)]);

    expect(result.total).toBeNull();
    expect(result.counted).toBe(0);
  });

  it("given percentages outside 0 to 100, when computed, then they are clamped", () => {
    const [row] = computeCapacity([reading("a", -5, 130, AccountState.Available, 140)]).rows;

    expect(row).toMatchObject({ fiveHourUsed: 0, weeklyUsed: 100, spare: 100 });
  });
});
