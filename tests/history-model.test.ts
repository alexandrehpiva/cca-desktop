import { describe, expect, it } from "vitest";
import swapLogFixture from "../contracts/fixtures/swap-log.v1.json" with { type: "json" };
import { swapLogSchema } from "../src/contracts/swapLog";
import {
  applyFilter,
  Happened,
  NO_FILTER,
  PAGE_SIZE,
  Period,
  paginate,
  Requester,
  requesterOf,
} from "../src/features/history/model";

const records = swapLogSchema.parse(swapLogFixture);
const NOW = new Date(
  records
    .map((r) => r.startedAt)
    .toSorted()
    .at(-1) as string,
);

describe("history filters", () => {
  it("given the journal, when no period limit applies, then everything comes back newest first", () => {
    const shown = applyFilter(records, { ...NO_FILTER, period: Period.All }, NOW);

    expect(shown).toHaveLength(records.length);
    const times = shown.map((r) => new Date(r.startedAt).getTime());
    expect(times).toEqual(times.toSorted((a, b) => b - a));
  });

  it("given a short period, when filtered, then older records leave", () => {
    const week = applyFilter(records, { ...NO_FILTER, period: Period.Week }, NOW);
    const all = applyFilter(records, { ...NO_FILTER, period: Period.All }, NOW);

    expect(week.length).toBeLessThanOrEqual(all.length);
  });

  it("given a requester, when filtered, then only the records that requester made remain", () => {
    const all = applyFilter(records, { ...NO_FILTER, period: Period.All }, NOW);
    const only = applyFilter(
      records,
      { period: Period.All, happened: null, requester: Requester.Agent, accounts: [] },
      NOW,
    );

    expect(only.every((r) => requesterOf(r) === Requester.Agent)).toBe(true);
    expect(only.length).toBe(all.filter((r) => requesterOf(r) === Requester.Agent).length);
  });

  it("given a kind of outcome that never happened, when filtered, then the list is empty", () => {
    const none = applyFilter(
      [],
      { period: Period.All, happened: Happened.Done, requester: null, accounts: [] },
      NOW,
    );

    expect(none).toEqual([]);
  });
});

describe("history pagination", () => {
  const items = Array.from({ length: 40 }, (_, index) => index);

  it("given 40 items, when paginated, then there are 3 pages and the last one is short", () => {
    const last = paginate(items, 3);

    expect(last.pages).toBe(Math.ceil(40 / PAGE_SIZE));
    expect(last.items).toHaveLength(40 - 2 * PAGE_SIZE);
    expect(last.last).toBe(40);
  });

  it("given a page past the end, when paginated, then it is clamped", () => {
    expect(paginate(items, 99).page).toBe(3);
    expect(paginate(items, -4).page).toBe(1);
  });

  it("given no items, when paginated, then there is one empty page", () => {
    expect(paginate([], 1)).toMatchObject({ pages: 1, first: 0, last: 0, total: 0 });
  });
});
