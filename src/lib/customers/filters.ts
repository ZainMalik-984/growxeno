/**
 * The Customers list filters (owner request, 2026-12-29). Pure and client-safe,
 * so the filter bar shares the choices and the rules are unit-tested.
 */

import type { Prisma } from "@/generated/prisma/client";
import { todayRangePkt } from "@/lib/orders/date-ranges";
import { parseInstant } from "@/lib/time/pkt";

/** An order still being worked on, as the customer's own page counts it. */
export const OPEN_ORDER_STATUSES = ["PENDING", "ASSIGNED", "PROCESSING", "PARTIALLY_COMPLETED", "IN_REVISION"] as const;

export const ORDER_ACTIVITY = ["active", "inactive", "repeat", "none"] as const;
export const LAST_ORDER = ["7d", "30d", "quiet30", "quiet90"] as const;
/** Quick choices of when the customer was created; "custom" reads `from`/`to`. */
export const ADDED_PRESETS = ["today", "7d", "30d", "90d"] as const;
export const ADDED = [...ADDED_PRESETS, "custom"] as const;
export const CONTACT = ["whatsapp", "email", "phone", "missing"] as const;

export const ORDER_ACTIVITY_LABELS: Record<(typeof ORDER_ACTIVITY)[number], string> = {
  active: "Active",
  inactive: "None active",
  repeat: "Repeat (2+)",
  none: "No orders yet",
};
export const LAST_ORDER_LABELS: Record<(typeof LAST_ORDER)[number], string> = {
  "7d": "Past 7 days",
  "30d": "Past 30 days",
  quiet30: "Over 30 days ago",
  quiet90: "Over 90 days ago",
};
export const ADDED_LABELS: Record<(typeof ADDED_PRESETS)[number], string> = {
  today: "Today",
  "7d": "Past 7 days",
  "30d": "Past 30 days",
  "90d": "Past 90 days",
};
export const CONTACT_LABELS: Record<(typeof CONTACT)[number], string> = {
  whatsapp: "WhatsApp",
  email: "Email",
  phone: "Phone",
  missing: "No details",
};

export type CustomerFilters = {
  orders?: (typeof ORDER_ACTIVITY)[number];
  lastOrder?: (typeof LAST_ORDER)[number];
  added?: (typeof ADDED)[number];
  /** "2026-12-24" Pakistan days, both ends included; read only when `added` is "custom". */
  from?: string;
  to?: string;
  type?: "INDIVIDUAL" | "COMPANY";
  contact?: (typeof CONTACT)[number];
};

const DAY_MS = 86_400_000;

/** 00:00 PKT of the first of the last `days` days, today included. */
function sinceDays(days: number, now: Date): Date {
  return new Date(todayRangePkt(now).start.getTime() - (days - 1) * DAY_MS);
}

const dayStart = (day: string | undefined) => (day ? parseInstant(`${day}T00:00`) : null);

function addedRange(filters: CustomerFilters, now: Date): Prisma.DateTimeFilter | null {
  if (!filters.added) return null;
  if (filters.added !== "custom") {
    const days = filters.added === "today" ? 1 : Number.parseInt(filters.added, 10);
    return { gte: sinceDays(days, now) };
  }
  const from = dayStart(filters.from);
  const to = dayStart(filters.to);
  if (!from && !to) return null;
  return { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + DAY_MS) } : {}) };
}

/**
 * One clause per filter that is on, to be AND-ed: two of them look at the
 * customer's orders, so they must not share a key. A query cannot count related
 * rows, so the caller looks up who the repeat customers are.
 */
export function customerFilterClauses(
  filters: CustomerFilters,
  { now = new Date(), repeatIds = [] }: { now?: Date; repeatIds?: string[] } = {},
): Prisma.CustomerWhereInput[] {
  const clauses: Prisma.CustomerWhereInput[] = [];
  const open: Prisma.OrderWhereInput = { status: { in: [...OPEN_ORDER_STATUSES] } };

  if (filters.orders === "active") clauses.push({ orders: { some: open } });
  if (filters.orders === "inactive") clauses.push({ orders: { none: open } });
  if (filters.orders === "none") clauses.push({ orders: { none: {} } });
  if (filters.orders === "repeat") clauses.push({ id: { in: repeatIds } });

  if (filters.lastOrder === "7d" || filters.lastOrder === "30d") {
    clauses.push({ orders: { some: { createdAt: { gte: sinceDays(Number.parseInt(filters.lastOrder, 10), now) } } } });
  }
  // "Not in the last N days" means they have ordered, but not lately.
  if (filters.lastOrder === "quiet30" || filters.lastOrder === "quiet90") {
    const since = sinceDays(filters.lastOrder === "quiet30" ? 30 : 90, now);
    clauses.push({ orders: { some: {}, none: { createdAt: { gte: since } } } });
  }

  const added = addedRange(filters, now);
  if (added) clauses.push({ createdAt: added });

  if (filters.type) clauses.push({ type: filters.type });

  if (filters.contact === "whatsapp") clauses.push({ whatsappNumber: { not: null } });
  if (filters.contact === "email") clauses.push({ email: { not: null } });
  if (filters.contact === "phone") clauses.push({ phone: { not: null } });
  if (filters.contact === "missing") clauses.push({ email: null, phone: null, whatsappNumber: null });

  return clauses;
}
