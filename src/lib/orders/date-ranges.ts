/**
 * Day-boundary helpers for "due today" / "due this week" filters
 * (specification Section 28).
 *
 * Pure. Uses UTC pending a configurable `business_timezone` system setting
 * (docs/ARCHITECTURE.md §10's documented default) — there is no Settings UI
 * yet to change it, so this is the one place to update when there is.
 */

export function todayRangeUtc(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

/** Monday 00:00 through the following Monday 00:00, UTC. */
export function thisWeekRangeUtc(now: Date = new Date()): { start: Date; end: Date } {
  const { start: todayStart } = todayRangeUtc(now);
  const daysSinceMonday = (todayStart.getUTCDay() + 6) % 7;
  const start = new Date(todayStart.getTime() - daysSinceMonday * 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  return { start, end };
}

const PKT_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 24 * 3_600_000;

/**
 * Today in Pakistan time (owner request, 2026-12-24): 00:00 PKT to 00:00 PKT
 * the next day, as instants. Use this for anything stored as an instant — an
 * order's deadline, when it was assigned or finished. The UTC versions above
 * stay for date-only columns (daily statistics).
 */
export function todayRangePkt(now: Date = new Date()): { start: Date; end: Date } {
  const local = now.getTime() + PKT_OFFSET_MS;
  const startLocal = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  const start = new Date(startLocal - PKT_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** Monday 00:00 PKT through the following Monday 00:00 PKT. */
export function thisWeekRangePkt(now: Date = new Date()): { start: Date; end: Date } {
  const { start: todayStart } = todayRangePkt(now);
  // Which weekday it is in Pakistan: shift to PKT, then read it as UTC.
  const weekday = new Date(todayStart.getTime() + PKT_OFFSET_MS).getUTCDay();
  const start = new Date(todayStart.getTime() - ((weekday + 6) % 7) * DAY_MS);
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}
