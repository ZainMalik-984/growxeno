import { describe, expect, it } from "vitest";

import { thisWeekRangePkt, thisWeekRangeUtc, todayRangePkt, todayRangeUtc } from "@/lib/orders/date-ranges";

describe("todayRangeUtc", () => {
  it("spans exactly one UTC day starting at midnight", () => {
    const now = new Date("2026-09-16T14:32:00Z");
    const { start, end } = todayRangeUtc(now);
    expect(start.toISOString()).toBe("2026-09-16T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-17T00:00:00.000Z");
  });
});

describe("thisWeekRangeUtc", () => {
  it("starts on Monday and spans exactly seven days, for a mid-week date", () => {
    // 2026-09-16 is a Wednesday.
    const now = new Date("2026-09-16T14:32:00Z");
    const { start, end } = thisWeekRangeUtc(now);
    expect(start.toISOString()).toBe("2026-09-14T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-21T00:00:00.000Z");
  });

  it("treats Sunday as the last day of the week, not the first", () => {
    // 2026-09-20 is a Sunday.
    const now = new Date("2026-09-20T05:00:00Z");
    const { start, end } = thisWeekRangeUtc(now);
    expect(start.toISOString()).toBe("2026-09-14T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-21T00:00:00.000Z");
  });

  it("resolves Monday itself to the week that starts on it", () => {
    const now = new Date("2026-09-14T00:00:00Z");
    const { start } = thisWeekRangeUtc(now);
    expect(start.toISOString()).toBe("2026-09-14T00:00:00.000Z");
  });
});

describe("Pakistan day and week ranges", () => {
  it("a day starts at 00:00 PKT, which is 19:00 UTC the evening before", () => {
    const { start, end } = todayRangePkt(new Date("2026-09-16T14:32:00Z"));
    expect(start.toISOString()).toBe("2026-09-15T19:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-16T19:00:00.000Z");
  });

  it("just after midnight in Pakistan is already the next day", () => {
    // 20:00 UTC on the 16th is 01:00 PKT on the 17th.
    const { start } = todayRangePkt(new Date("2026-09-16T20:00:00Z"));
    expect(start.toISOString()).toBe("2026-09-16T19:00:00.000Z");
  });

  it("the week starts Monday 00:00 PKT", () => {
    // Wednesday 2026-09-16.
    const { start, end } = thisWeekRangePkt(new Date("2026-09-16T14:32:00Z"));
    expect(start.toISOString()).toBe("2026-09-13T19:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-20T19:00:00.000Z");
  });

  it("Sunday evening UTC that is already Monday in Pakistan belongs to the new week", () => {
    // 2026-09-20 (Sunday) 20:00 UTC is Monday 2026-09-21 01:00 PKT.
    const { start } = thisWeekRangePkt(new Date("2026-09-20T20:00:00Z"));
    expect(start.toISOString()).toBe("2026-09-20T19:00:00.000Z");
  });
});
