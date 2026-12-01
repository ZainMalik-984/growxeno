"use server";

import { authorizeAction } from "@/lib/auth/authorize";
import { resolveScope } from "@/lib/permissions/scope";
import { orderVisibility } from "@/lib/orders/visibility";
import { listFlatOrderItems } from "@/lib/orders/queries";
import { ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import type { OrderItemStatus } from "@/generated/prisma/client";

export type ExportItemRow = {
  orderNumber: number;
  serviceName: string;
  channelLink: string | null;
  status: string;
  outsourcedWorkerName: string | null;
  startingCount: number | null;
  need: number | null;
  targetCount: number | null;
  currentCount: number | null;
  deadline: string | null;
  assignedAt: string | null;
};

export async function fetchExportItems(filters: {
  outsourcedWorkerId?: string;
  itemStatus?: string[];
}): Promise<{ ok: true; rows: ExportItemRow[] } | { ok: false; error: string }> {
  const auth = await authorizeAction("orders.view");
  if (!auth.ok) return { ok: false, error: auth.message };

  const { actor } = auth;
  const visibility = orderVisibility((key) => actor.permissions.has(key));
  if (!visibility.orderDetails) return { ok: false, error: "Not authorized to export order items." };

  const scopeLevel = resolveScope(actor.permissions, "orders.view");
  const scope =
    scopeLevel === "ALL"
      ? ({ mode: "ALL" } as const)
      : ({
          mode: "ASSIGNED",
          userId: actor.user.id,
          outsourcedWorkerId: actor.outsourcedWorkerId,
        } as const);

  const itemStatus = (filters.itemStatus ?? []).filter((s): s is OrderItemStatus =>
    ["PENDING", "PROCESSING", "DONE", "REFILL", "CANCELLED"].includes(s),
  );

  const result = await listFlatOrderItems(
    {
      outsourcedWorkerId: filters.outsourcedWorkerId || undefined,
      itemStatus: itemStatus.length > 0 ? itemStatus : undefined,
    },
    scope,
    { limit: 2000 },
  );

  const rows: ExportItemRow[] = result.rows.map((row) => {
    const need =
      row.targetCount != null && row.startingCount != null ? row.targetCount - row.startingCount : null;
    return {
      orderNumber: row.orderNumber,
      serviceName: row.serviceName,
      channelLink: row.channelLink,
      status: ORDER_ITEM_STATUS_LABELS[row.status],
      outsourcedWorkerName: row.outsourcedWorker?.name ?? null,
      startingCount: row.startingCount,
      need,
      targetCount: row.targetCount,
      currentCount: row.currentCount,
      deadline: row.deadline?.toISOString() ?? null,
      assignedAt: row.assignedAt?.toISOString() ?? null,
    };
  });

  return { ok: true, rows };
}
