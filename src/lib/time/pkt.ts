/**
 * The app runs on Pakistan time (PKT, UTC+5, no daylight saving; owner request,
 * 2026-12-24): what people type into a date field, and what the pages show, is
 * PKT. The database still stores instants, so this is the one place that
 * converts between the two. Pure and client-safe, so it is unit-tested.
 */

export const PKT_TIME_ZONE = "Asia/Karachi";
export const PKT_OFFSET_MS = 5 * 3_600_000;

const pad = (n: number) => String(n).padStart(2, "0");

/** A `datetime-local` value: "2026-12-24T09:30" (seconds are tolerated). */
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/**
 * The instant a string means. A value with no zone ("2026-12-24T09:30", what a
 * `datetime-local` input gives) is Pakistan time; one with Z or an offset keeps
 * it. Null when it is not a date.
 */
export function parseInstant(value: string): Date | null {
  const text = value.trim();
  const local = LOCAL_DATE_TIME.exec(text);
  if (local) {
    const [, y, mo, d, h, mi, s] = local;
    const utc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
    const date = new Date(utc - PKT_OFFSET_MS);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** A `datetime-local` value (PKT) → an ISO instant for the server. */
export function pktInputToIso(value: string): string | null {
  return parseInstant(value)?.toISOString() ?? null;
}

/** An instant → the value a `datetime-local` input expects, in PKT ("2026-12-24T14:30"). */
export function toPktInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const p = new Date(date.getTime() + PKT_OFFSET_MS);
  return `${p.getUTCFullYear()}-${pad(p.getUTCMonth() + 1)}-${pad(p.getUTCDate())}T${pad(p.getUTCHours())}:${pad(p.getUTCMinutes())}`;
}

/** Right now as a `datetime-local` value in PKT (for a field's `max`). */
export function nowPktInputValue(now: Date = new Date()): string {
  return toPktInputValue(now);
}

/** The Pakistan calendar day of an instant, "2026-12-24". */
export function pktDateKey(value: Date | string = new Date()): string {
  return toPktInputValue(value).slice(0, 10);
}

/** Calendar days in Pakistan from `from` to `now`: 0 on the same day, 1 the next, and so on. */
export function pktDaysSince(from: Date, now: number): number {
  const day = (ms: number) => Math.floor((ms + PKT_OFFSET_MS) / 86_400_000);
  return day(now) - day(from.getTime());
}

/** How long ago, in Pakistan calendar days: "Today", "1 day ago", "5 days ago". */
export function daysAgoLabel(from: Date, now: number): string {
  const days = pktDaysSince(from, now);
  return days <= 0 ? "Today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

/** What is left until a deadline, in Pakistan calendar days. */
export function daysLeftLabel(deadline: Date, now: number): { label: string; overdue: boolean } {
  const days = 0 - pktDaysSince(deadline, now);
  const overdue = deadline.getTime() < now;
  const count = Math.abs(days);
  const unit = count === 1 ? "day" : "days";
  if (days === 0) return { label: overdue ? "Overdue" : "Due today", overdue };
  return { label: overdue ? `${count} ${unit} overdue` : `${count} ${unit} left`, overdue };
}
