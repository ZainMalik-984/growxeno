"use server";

import { z } from "zod";

import { authorizeAction } from "@/lib/auth/authorize";
import { resolveScope } from "@/lib/permissions/scope";
import { orderVisibility, seesInternalAlerts } from "@/lib/orders/visibility";
import { ALERT_AUDIENCES, ALERT_LEVELS } from "@/lib/orders/alert-rules";
import { allowedItemExtraFilters } from "@/lib/orders/item-filters";
import { listFlatOrderItems } from "@/lib/orders/queries";
import { ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import { completedOf, needOf, remainingOf } from "./item-columns";

/** A file holds this many items at most. */
const EXPORT_LIMIT = 2000;

export type ExportItemRow = {
  orderNumber: number;
  serviceName: string;
  channelLink: string | null;
  status: string;
  assigneeName: string | null;
  startingCount: number | null;
  currentCount: number | null;
  completed: number | null;
  need: number | null;
  remaining: number | null;
  targetCount: number | null;
  deadline: string | null;
  assignedAt: string | null;
};

/** The Items view's filters; several statuses may be picked at once. */
const filtersSchema = z.object({
  search: z.string().trim().max(120).optional(),
  outsourcedWorkerId: z.uuid().optional(),
  itemStatus: z.array(z.enum(["PENDING", "PROCESSING", "DONE", "REFILL", "CANCELLED"])).optional(),
  workerPay: z.enum(["paid", "unpaid"]).optional(),
  /** Present when only items with an open alert are wanted. */
  alert: z.object({ level: z.enum(ALERT_LEVELS).optional(), audience: z.enum(ALERT_AUDIENCES).optional() }).optional(),
  /** The page's other filters, carried over from the Items view. */
  more: z
    .object({
      source: z.enum(["FIVERR", "EXTERNAL"]).optional(),
      fiverrAccountId: z.uuid().optional(),
      workerId: z.uuid().optional(),
      serviceId: z.uuid().optional(),
      categoryId: z.uuid().optional(),
      screenshotRequests: z.boolean().optional(),
      assigned: z.enum(["0"]).optional(),
      overdue: z.boolean().optional(),
      dueThisWeek: z.boolean().optional(),
    })
    .optional(),
});

export async function fetchExportItems(
  input: z.input<typeof filtersSchema>,
): Promise<{ ok: true; rows: ExportItemRow[]; total: number } | { ok: false; error: string }> {
  const auth = await authorizeAction("orders.view");
  if (!auth.ok) return { ok: false, error: auth.message };

  const { actor } = auth;
  const visibility = orderVisibility((key) => actor.permissions.has(key));
  if (!visibility.orderDetails) return { ok: false, error: "Not authorized to export order items." };

  const parsed = filtersSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those filters can't be used." };
  const filters = parsed.data;

  const scopeLevel = resolveScope(actor.permissions, "orders.view");
  const scope =
    scopeLevel === "ALL"
      ? ({ mode: "ALL" } as const)
      : ({
          mode: "ASSIGNED",
          userId: actor.user.id,
          outsourcedWorkerId: actor.outsourcedWorkerId,
        } as const);

  const result = await listFlatOrderItems(
    {
      // As on the page: only what this actor may filter by.
      ...allowedItemExtraFilters(filters.more ?? {}, visibility),
      search: filters.search,
      outsourcedWorkerId: filters.outsourcedWorkerId,
      itemStatus: filters.itemStatus?.length ? filters.itemStatus : undefined,
      // As on the page: what workers are paid is a cost, so only those who may see it filter by it.
      workerPay: visibility.costs ? filters.workerPay : undefined,
      // As on the page: alerts are the team's.
      alert: seesInternalAlerts(visibility, { userId: actor.user.id, outsourcedWorkerId: actor.outsourcedWorkerId }) ? filters.alert : undefined,
    },
    scope,
    { limit: EXPORT_LIMIT },
  );

  const rows: ExportItemRow[] = result.rows.map((row) => ({
    orderNumber: row.orderNumber,
    serviceName: row.serviceName,
    channelLink: row.channelLink,
    status: ORDER_ITEM_STATUS_LABELS[row.status],
    assigneeName: row.outsourcedWorker?.name ?? row.workerName,
    startingCount: row.startingCount,
    currentCount: row.currentCount,
    completed: completedOf(row),
    need: needOf(row),
    remaining: remainingOf(row),
    targetCount: row.targetCount,
    deadline: row.deadline?.toISOString() ?? null,
    assignedAt: row.assignedAt?.toISOString() ?? null,
  }));

  return { ok: true, rows, total: result.total };
}
