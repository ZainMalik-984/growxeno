import type { OrderSource } from "@/generated/prisma/client";
import type { OrderVisibility } from "./visibility";

/** The Orders view's own filters, which the Items view and its export take too (owner request, 2027-01-02). */
export type ItemExtraFilters = {
  source?: OrderSource;
  fiverrAccountId?: string;
  workerId?: string;
  serviceId?: string;
  categoryId?: string;
  /** Items with a worker's request waiting for the team. */
  screenshotRequests?: boolean;
  /** "0": only items with nobody assigned. */
  assigned?: "0";
  overdue?: boolean;
  dueThisWeek?: boolean;
};

export const ITEM_EXTRA_FILTER_LABELS: Record<keyof ItemExtraFilters, string> = {
  source: "Source",
  fiverrAccountId: "Fiverr account",
  categoryId: "Category",
  serviceId: "Service",
  workerId: "Employee",
  screenshotRequests: "Worker requests",
  assigned: "Unassigned",
  overdue: "Overdue",
  dueThisWeek: "Due this week",
};

/** Keeps the filters that are set and that this actor may use, as the Orders list does. Anything else passed in is left behind. */
export function allowedItemExtraFilters(
  filters: ItemExtraFilters,
  visibility: Pick<OrderVisibility, "orderDetails" | "parties" | "allItems">,
): ItemExtraFilters {
  const allowed: Record<keyof ItemExtraFilters, unknown> = {
    source: visibility.orderDetails ? filters.source : undefined,
    // Which Fiverr profile an order came in on is for admins and employees only.
    fiverrAccountId: visibility.orderDetails && visibility.parties ? filters.fiverrAccountId : undefined,
    workerId: filters.workerId,
    categoryId: filters.categoryId,
    serviceId: filters.serviceId,
    screenshotRequests: visibility.allItems ? filters.screenshotRequests : undefined,
    assigned: filters.assigned,
    overdue: filters.overdue,
    dueThisWeek: filters.dueThisWeek,
  };
  return Object.fromEntries(Object.entries(allowed).filter(([, value]) => value)) as ItemExtraFilters;
}
