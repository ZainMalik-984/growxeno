import "server-only";

import { effectiveTrackedStats, type StatKey } from "@/lib/services/tracked-stats";
import type { OrderAlertAudience, OrderAlertLevel, OrderItemStatus, OrderSource, OrderStatus, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { platformOf } from "@/lib/services/link-field";
import { categoryImageUrl } from "@/lib/categories/images";
import type { ItemExtraFilters } from "./item-filters";
import { serviceLabel } from "@/lib/services/label";
import type { ServiceMetricType } from "@/lib/services/metric-type";
import { openAlertWhere, type AlertFilter, type OrderAlertRow, type OrderAlertViewer } from "./alert-rules";
import { assignedItemWhere, type AssignmentIdentity } from "./assignment";
import { thisWeekRangePkt, todayRangePkt } from "./date-ranges";

/**
 * Read queries for Orders (specification Sections 26–34), documented in full
 * in docs/ORDERS.md §8.
 *
 * All filtering and searching happens in PostgreSQL — never "fetch everything
 * and filter in JavaScript" (Section 31). Combined item-level predicates
 * (service + worker together, say) are folded into ONE `items: { some: {} }`
 * clause so they match the SAME item, not two different ones on the same
 * order — a deliberate semantic choice, not an oversight.
 */

export const ORDERS_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type OrderScope = { mode: "ALL" } | ({ mode: "ASSIGNED" } & AssignmentIdentity);

export type OrderListFilters = {
  page?: number;
  pageSize?: number;
  /** Show every page up to `page`, not only that one (owner request, 2026-12-25). */
  expand?: boolean;
  search?: string;
  status?: OrderStatus | OrderStatus[];
  source?: OrderSource;
  /** Orders that came in on this Fiverr profile (2026-11-15). */
  fiverrAccountId?: string;
  customerId?: string;
  workerId?: string;
  outsourcedWorkerId?: string;
  serviceId?: string;
  categoryId?: string;
  /** "0": only orders with nobody assigned. */
  assigned?: "0";
  overdue?: boolean;
  dueThisWeek?: boolean;
  /** Orders with a screenshot request waiting for the team (2026-11-11). */
  screenshotRequests?: boolean;
  /** Orders with an open alert (2027-01-02); the caller allows it for the team only. */
  alert?: AlertFilter;
  amountMin?: string;
  amountMax?: string;
  /**
   * By deadline (soonest or latest first; orders without one always last) or by order date
   * (`date` oldest first, `-date` newest first). Newest first when unset.
   */
  sort?: "deadline" | "-deadline" | "date" | "-date";
};

/**
 * Confirmed directly, 2026-10-05: "on the orders list page each row for
 * order should have progress bar and percentage... and each row would be a
 * dropdown and dropdown would show the order item, who its assigned to and
 * progress." `workerId` travels alongside `worker` purely for
 * `redactOrderListItems` (src/lib/orders/visibility.ts) to compare against
 * the viewing actor — it is never rendered itself.
 */
export type OrderListItemRow = {
  id: string;
  orderId: string;
  serviceName: string;
  /** The service's own name and its category, shown as logo + name (2026-11-15). */
  serviceTitle: string;
  categoryName: string;
  categoryImageUrl: string | null;
  metricType: ServiceMetricType | null;
  workerId: string | null;
  worker: { id: string; fullName: string } | null;
  outsourcedWorker: { id: string; name: string } | null;
  currentCount: number | null;
  targetCount: number | null;
  /** The snapshot taken at creation — see the schema doc comment. Feeds `aggregateProgress`, never rendered directly. */
  startingCount: number | null;
  status: OrderItemStatus;
  /** The worker's deadline for this item. */
  deadline: Date | null;
  /** The client's channel (metric services only). */
  channelLink: string | null;
  /** Channel or video name read from YouTube, when known (2026-11-11). */
  channelTitle: string | null;
  /** What the assigned worker is paid. Redacted by redactOrderListItems. */
  workerCost: string | null;
  workerCostCurrency: string;
  /** A screenshot request on this item is waiting for the team (2026-11-11). */
  hasOpenRequest: boolean;
  /** The worker said they can't continue; waiting for the team to reassign. */
  hasWithdrawRequest: boolean;
};

export type OrderListRow = {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  source: OrderSource;
  customerName: string | null;
  /** Source details (2026-11-15), shown to admins and employees only (orderSourceInfo). */
  customerEmail: string | null;
  customerPhone: string | null;
  customerWhatsapp: string | null;
  fiverrProfileName: string | null;
  externalReference: string | null;
  orderDate: Date | null;
  notes: string | null;
  deadline: Date | null;
  totalAmount: string;
  currency: string;
  itemCount: number;
  items: OrderListItemRow[];
  /** Open alerts, for the list's marker; shown to the team only (order-table-rows.ts). */
  openAlerts: Array<{ audience: OrderAlertAudience; level: OrderAlertLevel; body: string }>;
  createdAt: Date;
};

export type OrderListResult = {
  rows: OrderListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

// Closed = delivered, finalized or refunded/cancelled (2026-11-03 rework). A
// Completed order still has to be delivered, so it is still open.
const DONE_STATUSES: OrderStatus[] = ["DELIVERED", "FINALIZED", "CANCELLED"];

/**
 * The WHERE clause behind the orders list: scope (an ASSIGNED actor only ever
 * matches orders holding one of their items) plus every list filter. Shared by
 * `listOrders` and `countOrdersByStatus` so the status-tab counts can never
 * disagree with the rows, or count orders the actor may not see.
 */
function buildOrderListWhere(
  filters: OrderListFilters,
  scope: OrderScope,
  options: { ignoreStatus?: boolean } = {},
): Prisma.OrderWhereInput {
  const itemFilter: Prisma.OrderItemWhereInput = {};
  if (filters.serviceId) itemFilter.serviceId = filters.serviceId;
  if (filters.categoryId) itemFilter.categoryId = filters.categoryId;
  if (filters.workerId) itemFilter.workerId = filters.workerId;
  if (filters.outsourcedWorkerId) itemFilter.outsourcedWorkerId = filters.outsourcedWorkerId;
  // Any request waiting for the team: screenshots or "can't continue" (2026-11-11).
  if (filters.screenshotRequests) itemFilter.updates = { some: { isRequest: true, resolvedAt: null } };
  const hasItemFilter = Object.keys(itemFilter).length > 0;

  const and: Prisma.OrderWhereInput[] = [];
  if (hasItemFilter) and.push({ items: { some: itemFilter } });
  if (scope.mode === "ASSIGNED") and.push({ items: { some: assignedItemWhere(scope) } });

  if (filters.status && !options.ignoreStatus) {
    and.push({ status: Array.isArray(filters.status) ? { in: filters.status } : filters.status });
  }
  if (filters.source) and.push({ source: filters.source });
  if (filters.fiverrAccountId) and.push({ fiverrAccountId: filters.fiverrAccountId });
  if (filters.customerId) and.push({ customerId: filters.customerId });
  if (filters.alert) and.push({ alerts: { some: openAlertWhere(filters.alert) } });

  if (filters.assigned === "0") {
    and.push({ items: { none: { OR: [{ workerId: { not: null } }, { outsourcedWorkerId: { not: null } }] } } });
  }

  // A worker's deadlines are their own items' deadlines, never the order's
  // (owner request, 2026-11-03 — see visibility.ts), so the date filters
  // match on those for an ASSIGNED actor.
  const deadlineMatch = (range: Prisma.DateTimeNullableFilter): Prisma.OrderWhereInput =>
    scope.mode === "ASSIGNED" ? { items: { some: { ...assignedItemWhere(scope), deadline: range } } } : { deadline: range };
  if (filters.overdue) {
    and.push({ ...deadlineMatch({ lt: new Date() }), status: { notIn: DONE_STATUSES } });
  }
  if (filters.dueThisWeek) {
    const { start, end } = thisWeekRangePkt();
    and.push(deadlineMatch({ gte: start, lt: end }));
  }

  if (filters.amountMin) and.push({ totalAmount: { gte: filters.amountMin } });
  if (filters.amountMax) and.push({ totalAmount: { lte: filters.amountMax } });

  const search = filters.search?.trim();
  if (search) {
    const numeric = /^\d+$/.test(search) ? Number(search) : undefined;
    and.push({
      OR: [
        ...(numeric !== undefined ? [{ orderNumber: numeric }] : []),
        // Searching a field is a way of reading it: a worker (ASSIGNED scope)
        // may not see an order's reference, notes or customer, so their search
        // never matches on them (2026-11-03).
        ...(scope.mode === "ASSIGNED"
          ? []
          : [
              { externalReference: { contains: search, mode: "insensitive" as const } },
              { notes: { contains: search, mode: "insensitive" as const } },
              { customer: { name: { contains: search, mode: "insensitive" as const } } },
            ]),
        {
          items: {
            some: {
              OR: [
                { description: { contains: search, mode: "insensitive" } },
                { service: { name: { contains: search, mode: "insensitive" } } },
                { category: { name: { contains: search, mode: "insensitive" } } },
                { worker: { fullName: { contains: search, mode: "insensitive" } } },
                { outsourcedWorker: { name: { contains: search, mode: "insensitive" } } },
                { channelLink: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        },
      ],
    });
  }

  return and.length > 0 ? { AND: and } : {};
}

/**
 * Order counts per status for the Orders page tabs: every current filter
 * EXCEPT status itself (so each tab says how many it would show), within the
 * same scope as the list.
 */
export async function countOrdersByStatus(
  filters: OrderListFilters,
  scope: OrderScope,
): Promise<{ total: number; byStatus: Partial<Record<OrderStatus, number>> }> {
  const groups = await prisma.order.groupBy({
    by: ["status"],
    where: buildOrderListWhere(filters, scope, { ignoreStatus: true }),
    _count: { _all: true },
  });
  const byStatus: Partial<Record<OrderStatus, number>> = {};
  let total = 0;
  for (const group of groups) {
    byStatus[group.status] = group._count._all;
    total += group._count._all;
  }
  return { total, byStatus };
}

export async function listOrders(
  filters: OrderListFilters,
  scope: OrderScope,
): Promise<OrderListResult> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(filters.pageSize ?? ORDERS_PAGE_SIZE)));

  const where = buildOrderListWhere(filters, scope);

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        source: true,
        deadline: true,
        totalAmount: true,
        currency: true,
        createdAt: true,
        externalReference: true,
        notes: true,
        fiverrAccount: { select: { name: true } },
        customer: { select: { name: true, email: true, phone: true, whatsappNumber: true } },
        _count: { select: { items: true } },
        alerts: { where: { closedAt: null }, select: { audience: true, level: true, body: true }, orderBy: { createdAt: "desc" } },
      },
      orderBy: [
        ...(filters.sort === "deadline" || filters.sort === "-deadline"
          ? [{ deadline: { sort: filters.sort === "deadline" ? ("asc" as const) : ("desc" as const), nulls: "last" as const } }]
          : []),
        { createdAt: filters.sort === "date" ? "asc" : "desc" },
        { id: filters.sort === "date" ? "asc" : "desc" },
      ],
      skip: filters.expand ? 0 : (page - 1) * pageSize,
      take: filters.expand ? page * pageSize : pageSize,
    }),
  ]);

  // A second, FLAT query rather than nesting `items` (with ITS worker/
  // outsourcedWorker) inside the `order.findMany` above — Prisma's
  // driver-adapter query engine issues one extra sequential round trip per
  // relation LEVEL on a nested select, not per row, which only pays off once
  // for a page load (unlike the per-navigation cost that drove the same
  // choice in getCurrentActor(), src/lib/auth/session.ts). Still nests one
  // level (service/worker/outsourcedWorker) — acceptable here.
  const orderIds = orders.map((order) => order.id);
  const items = orderIds.length
    ? await prisma.orderItem.findMany({
        where: { orderId: { in: orderIds } },
        select: {
          id: true,
          orderId: true,
          currentCount: true,
          targetCount: true,
          startingCount: true,
          status: true,
          deadline: true,
          channelLink: true,
          statsTitle: true,
          workerCost: true,
          workerCostCurrency: true,
          service: { select: { name: true, metricType: true, category: { select: { name: true, imagePath: true } } } },
          worker: { select: { id: true, fullName: true } },
          outsourcedWorker: { select: { id: true, name: true } },
          updates: { where: { isRequest: true, resolvedAt: null }, select: { id: true, requestType: true, authorLabel: true, body: true, createdAt: true }, take: 5 },
        },
        orderBy: { createdAt: "asc" },
      })
    : [];

  const itemsByOrderId = new Map<string, OrderListItemRow[]>();
  for (const item of items) {
    const row: OrderListItemRow = {
      id: item.id,
      orderId: item.orderId,
      serviceName: serviceLabel(item.service.name, item.service.category.name),
      serviceTitle: item.service.name,
      categoryName: item.service.category.name,
      categoryImageUrl: categoryImageUrl(item.service.category.imagePath),
      metricType: item.service.metricType,
      workerId: item.worker?.id ?? null,
      worker: item.worker,
      outsourcedWorker: item.outsourcedWorker,
      currentCount: item.currentCount,
      targetCount: item.targetCount,
      startingCount: item.startingCount,
      status: item.status,
      deadline: item.deadline,
      channelLink: item.channelLink,
      channelTitle: item.statsTitle,
      workerCost: item.workerCost ? item.workerCost.toString() : null,
      workerCostCurrency: item.workerCostCurrency,
      hasOpenRequest: item.updates.some((u) => u.requestType === "SCREENSHOTS"),
      hasWithdrawRequest: item.updates.some((u) => u.requestType === "WITHDRAW"),
    };
    const existing = itemsByOrderId.get(item.orderId);
    if (existing) existing.push(row);
    else itemsByOrderId.set(item.orderId, [row]);
  }

  return {
    rows: orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      source: order.source,
      customerName: order.customer?.name ?? null,
      customerEmail: order.customer?.email ?? null,
      customerPhone: order.customer?.phone ?? null,
      customerWhatsapp: order.customer?.whatsappNumber ?? null,
      fiverrProfileName: order.fiverrAccount?.name ?? null,
      externalReference: order.externalReference,
      orderDate: order.createdAt,
      notes: order.notes,
      deadline: order.deadline,
      totalAmount: order.totalAmount.toString(),
      currency: order.currency,
      itemCount: order._count.items,
      items: itemsByOrderId.get(order.id) ?? [],
      openAlerts: order.alerts,
      createdAt: order.createdAt,
    })),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export type OrderItemRow = {
  id: string;
  service: { id: string; name: string; metricType: ServiceMetricType | null };
  /** imageUrl: the category's logo, shown before the service name (2026-11-14). */
  category: { id: string; name: string; imageUrl: string | null };
  worker: { id: string; fullName: string } | null;
  outsourcedWorker: { id: string; name: string } | null;
  description: string | null;
  /** The worker's deadline for this item — see the OrderItem.deadline doc comment. */
  deadline: Date | null;
  /** True when someone set `deadline` by hand instead of it following the order. */
  deadlineOverridden: boolean;
  channelLink: string | null;
  targetCount: number | null;
  currentCount: number | null;
  /** Feeds the client-side cost preview in `order-items-panel.tsx` (required = target − starting). See the schema doc comment. */
  startingCount: number | null;
  workerCost: string | null;
  workerCostCurrency: string;
  status: OrderItemStatus;
  /** When the current worker was assigned (owner request, 2026-11-03: workers see how long ago). */
  assignedAt: Date | null;
  /** When the item reached Done or Cancelled. */
  finishedAt: Date | null;
  /** The team accepted the worker's delivery (2026-11-12). */
  deliveryAcceptedAt: Date | null;
  /** The worker's pay for this item is marked as already paid (2026-11-18). */
  workerPaidAt: Date | null;
  /** Public YouTube stats for the link, null for other platforms (2026-11-10). */
  stats: ItemStats | null;
  /** Posts in the item's updates thread (2026-11-11). */
  updateCount: number;
  /** A screenshot request on this item is waiting for the team. */
  hasOpenRequest: boolean;
  /** The worker said they can't continue (2026-11-11); waiting for the team. */
  withdrawRequest: { id: string; authorLabel: string; reason: string | null; createdAt: Date } | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ItemStatsReading = {
  id: string;
  takenAt: Date;
  trigger: "INITIAL" | "MANUAL" | "SCHEDULED";
  subscribers: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Who pressed Refresh; null for automatic readings. */
  by: string | null;
};

export type ItemStats = {
  kind: "CHANNEL" | "VIDEO" | null;
  /** UC… channel id or video id, once the link has been read. */
  sourceId: string | null;
  title: string | null;
  fetchedAt: Date | null;
  error: string | null;
  /** Readings for the current link, oldest first; the first is the baseline. */
  readings: ItemStatsReading[];
  /** The stats the service follows (2026-11-13): only these are shown. */
  tracked: StatKey[];
};

export type OrderNoteRow = {
  id: string;
  body: string;
  author: { id: string; fullName: string };
  createdAt: Date;
};

export type OrderActivityRow = {
  id: string;
  action: string;
  summary: string;
  actorLabel: string | null;
  createdAt: Date;
};

export type OrderDetail = {
  /** Newest first, closed ones included (alert-rules.ts decides who gets what). */
  alerts: OrderAlertRow[];
  id: string;
  orderNumber: number;
  status: OrderStatus;
  /** Null when redacted for a worker (src/lib/orders/visibility.ts). */
  source: OrderSource | null;
  externalReference: string | null;
  customer: { id: string; name: string; email: string | null; phone: string | null; whatsappNumber: string | null } | null;
  fiverrAccount: { id: string; name: string } | null;
  orderDate: Date;
  deadline: Date | null;
  totalAmount: string;
  currency: string;
  notes: string | null;
  deliveredAt: Date | null;
  refunded: boolean;
  /** Null when redacted for a worker. */
  createdBy: { id: string; fullName: string } | null;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItemRow[];
  internalNotes: OrderNoteRow[];
  activity: OrderActivityRow[];
};

const ACTIVITY_FEED_LIMIT = 30;

/** Stat counts are BigInt in the database; anything a page shows fits a JS number. */
function bigToNumber(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}

/** What an `OrderItemRow` is read from, without the stats history. */
const ITEM_ROW_SELECT = {
  id: true,
  description: true,
  deadline: true,
  deadlineOverridden: true,
  channelLink: true,
  targetCount: true,
  currentCount: true,
  startingCount: true,
  workerCost: true,
  workerCostCurrency: true,
  status: true,
  assignedAt: true,
  finishedAt: true,
  deliveryAcceptedAt: true,
  workerPaidAt: true,
  createdAt: true,
  updatedAt: true,
  service: { select: { id: true, name: true, metricType: true, trackedStats: true } },
  category: { select: { id: true, name: true, imagePath: true } },
  worker: { select: { id: true, fullName: true } },
  outsourcedWorker: { select: { id: true, name: true } },
  _count: { select: { updates: true } },
  updates: { where: { isRequest: true, resolvedAt: null }, select: { id: true, requestType: true, authorLabel: true, body: true, createdAt: true }, take: 5 },
  statsSourceId: true,
  statsSourceKind: true,
  statsTitle: true,
  statsFetchedAt: true,
  statsError: true,
} satisfies Prisma.OrderItemSelect;

const STAT_SNAPSHOTS_SELECT = {
  statSnapshots: {
    select: {
      id: true,
      sourceId: true,
      takenAt: true,
      trigger: true,
      subscribers: true,
      views: true,
      likes: true,
      comments: true,
      triggeredByLabel: true,
    },
    orderBy: { takenAt: "asc" },
  },
} satisfies Prisma.OrderItemSelect;

type ItemRecord = Prisma.OrderItemGetPayload<{ select: typeof ITEM_ROW_SELECT }>;
type SnapshotRecord = Prisma.OrderItemGetPayload<{ select: typeof STAT_SNAPSHOTS_SELECT }>["statSnapshots"][number];

function toOrderItemRow(item: ItemRecord, snapshots: readonly SnapshotRecord[]): OrderItemRow {
  return {
    id: item.id,
    service: item.service,
    category: { id: item.category.id, name: item.category.name, imageUrl: categoryImageUrl(item.category.imagePath) },
    worker: item.worker,
    outsourcedWorker: item.outsourcedWorker,
    description: item.description,
    deadline: item.deadline,
    deadlineOverridden: item.deadlineOverridden,
    channelLink: item.channelLink,
    targetCount: item.targetCount,
    currentCount: item.currentCount,
    startingCount: item.startingCount,
    workerCost: item.workerCost ? item.workerCost.toString() : null,
    workerCostCurrency: item.workerCostCurrency,
    status: item.status,
    assignedAt: item.assignedAt,
    finishedAt: item.finishedAt,
    deliveryAcceptedAt: item.deliveryAcceptedAt,
    workerPaidAt: item.workerPaidAt,
    updateCount: item._count.updates,
    hasOpenRequest: item.updates.some((u) => u.requestType === "SCREENSHOTS"),
    withdrawRequest: (() => {
      const w = item.updates.find((u) => u.requestType === "WITHDRAW");
      return w ? { id: w.id, authorLabel: w.authorLabel, reason: w.body, createdAt: w.createdAt } : null;
    })(),
    stats:
      platformOf(item.category.name) === "youtube" && item.channelLink
        ? {
            kind: item.statsSourceKind === "CHANNEL" || item.statsSourceKind === "VIDEO" ? item.statsSourceKind : null,
            sourceId: item.statsSourceId,
            title: item.statsTitle,
            fetchedAt: item.statsFetchedAt,
            error: item.statsError,
            tracked: effectiveTrackedStats(item.service.trackedStats, item.service.metricType as ServiceMetricType | null),
            readings: snapshots
              .filter((r) => r.sourceId === item.statsSourceId)
              .map((r) => ({
                id: r.id,
                takenAt: r.takenAt,
                trigger: r.trigger,
                subscribers: bigToNumber(r.subscribers),
                views: bigToNumber(r.views),
                likes: bigToNumber(r.likes),
                comments: bigToNumber(r.comments),
                by: r.triggeredByLabel,
              })),
          }
        : null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * The full items behind a page of the Items tab, by id, so a row can do what
 * the order page does. No stats history: the tab doesn't show it.
 */
export async function getOrderItemRows(ids: readonly string[]): Promise<Record<string, OrderItemRow>> {
  if (ids.length === 0) return {};
  const items = await prisma.orderItem.findMany({ where: { id: { in: [...ids] } }, select: ITEM_ROW_SELECT });
  return Object.fromEntries(items.map((item) => [item.id, toOrderItemRow(item, [])]));
}

export async function getOrderDetail(orderId: string): Promise<OrderDetail | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      source: true,
      externalReference: true,
      deadline: true,
      totalAmount: true,
      currency: true,
      notes: true,
      deliveredAt: true,
      refunded: true,
      createdAt: true,
      updatedAt: true,
      customer: { select: { id: true, name: true, email: true, phone: true, whatsappNumber: true } },
      fiverrAccount: { select: { id: true, name: true } },
      createdBy: { select: { id: true, fullName: true } },
      items: {
        select: { ...ITEM_ROW_SELECT, ...STAT_SNAPSHOTS_SELECT },
        orderBy: { createdAt: "asc" },
      },
      internalNotes: {
        select: { id: true, body: true, createdAt: true, author: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
      },
      alerts: {
        select: {
          id: true,
          audience: true,
          level: true,
          body: true,
          createdByLabel: true,
          createdAt: true,
          closedAt: true,
          closeReason: true,
          closedByLabel: true,
          resolutionNote: true,
        },
        orderBy: { createdAt: "desc" },
      },
      activity: {
        select: { id: true, action: true, summary: true, actorLabel: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: ACTIVITY_FEED_LIMIT,
      },
    },
  });

  if (!order) return null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    source: order.source,
    externalReference: order.externalReference,
    customer: order.customer,
    fiverrAccount: order.fiverrAccount,
    orderDate: order.createdAt,
    deadline: order.deadline,
    totalAmount: order.totalAmount.toString(),
    currency: order.currency,
    notes: order.notes,
    deliveredAt: order.deliveredAt,
    refunded: order.refunded,
    createdBy: order.createdBy,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map((item) => toOrderItemRow(item, item.statSnapshots)),
    internalNotes: order.internalNotes,
    alerts: order.alerts,
    activity: order.activity,
  };
}

/** The outsourced workers who would see an alert for all on this order. */
export async function listOrderAlertViewers(orderId: string): Promise<OrderAlertViewer[]> {
  const workers = await prisma.outsourcedWorker.findMany({
    where: { orderItems: { some: { orderId, status: { not: "CANCELLED" } } } },
    select: { id: true, name: true, user: { select: { isActive: true, invitePending: true } } },
    orderBy: { name: "asc" },
  });
  return workers.map((worker) => ({
    id: worker.id,
    name: worker.name,
    canSignIn: Boolean(worker.user?.isActive && !worker.user.invitePending),
  }));
}

/** Small aggregate counts for the dashboard (specification Section 37: counts, not row fetches). */
export async function getOrderCounts(scope: OrderScope): Promise<{
  open: number;
  overdue: number;
  dueToday: number;
  pending: number;
}> {
  const scopeFilter: Prisma.OrderWhereInput =
    scope.mode === "ASSIGNED" ? { items: { some: assignedItemWhere(scope) } } : {};
  const { start: todayStart, end: todayEnd } = todayRangePkt();

  const [open, overdue, dueToday, pending] = await Promise.all([
    prisma.order.count({ where: { ...scopeFilter, status: { notIn: DONE_STATUSES } } }),
    prisma.order.count({
      where: { ...scopeFilter, deadline: { lt: new Date() }, status: { notIn: DONE_STATUSES } },
    }),
    prisma.order.count({
      where: { ...scopeFilter, deadline: { gte: todayStart, lt: todayEnd }, status: { notIn: DONE_STATUSES } },
    }),
    prisma.order.count({ where: { ...scopeFilter, status: "PENDING" } }),
  ]);

  return { open, overdue, dueToday, pending };
}

/** Active users, for the internal-worker picker on an Order Item / filter bar. */
export async function listAssignableWorkers(): Promise<Array<{ id: string; fullName: string }>> {
  return prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
}

export type BoardItemRow = {
  id: string;
  orderId: string;
  orderNumber: number;
  serviceName: string;
  metricType: ServiceMetricType | null;
  currentCount: number | null;
  targetCount: number | null;
  startingCount: number | null;
  status: OrderItemStatus;
  worker: { id: string; fullName: string } | null;
  outsourcedWorker: { id: string; name: string } | null;
  workerCost: string | null;
  workerCostCurrency: string;
  deadline: Date | null;
};

/**
 * A cap, not a page — confirmed directly, 2026-10-08: the board's columns
 * ARE the grouping (by status), so there is no natural page boundary the
 * way the list view has one. Generous enough for real usage, small enough
 * to never fetch unboundedly. Most-recent-first, so if the cap is ever hit
 * it's older, presumably-settled items that drop off, not new ones.
 */
export const BOARD_ITEM_LIMIT = 300;

export type FlatOrderItemFilters = ItemExtraFilters & {
  search?: string;
  /** Items with a worker and pay set, by whether it is marked as paid; unpaid leaves out cancelled ones. */
  workerPay?: "paid" | "unpaid";
  outsourcedWorkerId?: string;
  itemStatus?: OrderItemStatus | OrderItemStatus[];
  /** Items of orders with an open alert; the caller allows it for the team only. */
  alert?: AlertFilter;
  page?: number;
  pageSize?: number;
  /** Show every page up to `page`, not only that one (owner request, 2026-12-25). */
  expand?: boolean;
};

export type FlatOrderItemRow = {
  id: string;
  orderId: string;
  orderNumber: number;
  serviceName: string;
  serviceTitle: string;
  categoryImageUrl: string | null;
  channelLink: string | null;
  /** What was read from a YouTube link, for its other links; null for other platforms. */
  linkStats: Pick<ItemStats, "kind" | "sourceId" | "title"> | null;
  status: OrderItemStatus;
  outsourcedWorker: { id: string; name: string } | null;
  /** The employee doing it, when it is not an outsourced worker. */
  workerName: string | null;
  workerPaid: boolean;
  startingCount: number | null;
  targetCount: number | null;
  currentCount: number | null;
  deadline: Date | null;
  assignedAt: Date | null;
};

export type FlatOrderItemResult = {
  rows: FlatOrderItemRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

/** Flat cross-order item list for the Order Items view and export. */
export async function listFlatOrderItems(
  filters: FlatOrderItemFilters,
  scope: OrderScope,
  options: { limit?: number } = {},
): Promise<FlatOrderItemResult> {
  const and: Prisma.OrderItemWhereInput[] = [];
  if (filters.outsourcedWorkerId) and.push({ outsourcedWorkerId: filters.outsourcedWorkerId });
  if (filters.alert) and.push({ order: { alerts: { some: openAlertWhere(filters.alert) } } });
  if (filters.serviceId) and.push({ serviceId: filters.serviceId });
  if (filters.categoryId) and.push({ categoryId: filters.categoryId });
  if (filters.workerId) and.push({ workerId: filters.workerId });
  if (filters.screenshotRequests) and.push({ updates: { some: { isRequest: true, resolvedAt: null } } });
  if (filters.assigned === "0") and.push({ workerId: null, outsourcedWorkerId: null });
  if (filters.source) and.push({ order: { source: filters.source } });
  if (filters.fiverrAccountId) and.push({ order: { fiverrAccountId: filters.fiverrAccountId } });
  // As in the orders list: a worker's deadlines are their items', everyone else's the order's.
  const dueWithin = (range: Prisma.DateTimeNullableFilter): Prisma.OrderItemWhereInput =>
    scope.mode === "ASSIGNED" ? { deadline: range } : { order: { deadline: range } };
  if (filters.overdue) and.push(dueWithin({ lt: new Date() }), { order: { status: { notIn: DONE_STATUSES } } });
  if (filters.dueThisWeek) {
    const { start, end } = thisWeekRangePkt();
    and.push(dueWithin({ gte: start, lt: end }));
  }
  if (filters.itemStatus) {
    and.push({ status: Array.isArray(filters.itemStatus) ? { in: filters.itemStatus } : filters.itemStatus });
  }
  if (filters.workerPay) {
    and.push({ workerCost: { not: null }, OR: [{ workerId: { not: null } }, { outsourcedWorkerId: { not: null } }] });
    and.push(filters.workerPay === "paid" ? { workerPaidAt: { not: null } } : { workerPaidAt: null, status: { not: "CANCELLED" } });
  }
  const search = filters.search?.trim();
  if (search) {
    const contains = { contains: search, mode: "insensitive" as const };
    and.push({
      OR: [
        ...(/^\d{1,9}$/.test(search) ? [{ order: { orderNumber: Number(search) } }] : []),
        // As in the orders list: an assigned worker's search never reaches the order's own details.
        ...(scope.mode === "ASSIGNED" ? [] : [{ order: { externalReference: contains } }, { order: { customer: { name: contains } } }]),
        { channelLink: contains },
        { statsTitle: contains },
        { description: contains },
        { service: { name: contains } },
        { category: { name: contains } },
        { worker: { fullName: contains } },
        { outsourcedWorker: { name: contains } },
      ],
    });
  }
  if (scope.mode === "ASSIGNED") and.push(assignedItemWhere(scope));
  const where: Prisma.OrderItemWhereInput = and.length > 0 ? { AND: and } : {};

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = filters.pageSize ?? ORDERS_PAGE_SIZE;

  const [items, total] = await Promise.all([
    prisma.orderItem.findMany({
      where,
      select: {
        id: true,
        status: true,
        channelLink: true,
        startingCount: true,
        targetCount: true,
        currentCount: true,
        deadline: true,
        assignedAt: true,
        statsSourceId: true,
        statsSourceKind: true,
        statsTitle: true,
        order: { select: { id: true, orderNumber: true } },
        service: { select: { name: true, category: { select: { name: true, imagePath: true } } } },
        outsourcedWorker: { select: { id: true, name: true } },
        worker: { select: { fullName: true } },
        workerPaidAt: true,
      },
      // The id settles items created together, so a longer page starts with the same rows.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(options.limit != null
        ? { take: options.limit }
        : filters.expand
          ? { take: page * pageSize, skip: 0 }
          : { take: pageSize, skip: (page - 1) * pageSize }),
    }),
    prisma.orderItem.count({ where }),
  ]);

  const rows: FlatOrderItemRow[] = items.map((item) => ({
    id: item.id,
    orderId: item.order.id,
    orderNumber: item.order.orderNumber,
    serviceName: serviceLabel(item.service.name, item.service.category.name),
    serviceTitle: item.service.name,
    categoryImageUrl: categoryImageUrl(item.service.category.imagePath),
    channelLink: item.channelLink,
    linkStats:
      platformOf(item.service.category.name) === "youtube" && item.channelLink
        ? {
            kind: item.statsSourceKind === "CHANNEL" || item.statsSourceKind === "VIDEO" ? item.statsSourceKind : null,
            sourceId: item.statsSourceId,
            title: item.statsTitle,
          }
        : null,
    status: item.status,
    outsourcedWorker: item.outsourcedWorker,
    workerName: item.worker?.fullName ?? null,
    workerPaid: item.workerPaidAt !== null,
    startingCount: item.startingCount,
    targetCount: item.targetCount,
    currentCount: item.currentCount,
    deadline: item.deadline,
    assignedAt: item.assignedAt,
  }));

  const resolvedPageSize = options.limit ?? pageSize;
  const pageCount = resolvedPageSize > 0 ? Math.ceil(total / resolvedPageSize) : 1;
  return { rows, total, page, pageSize: resolvedPageSize, pageCount };
}

/**
 * Flat, cross-order items for the Jira-style board
 * (`src/app/(app)/orders/orders-board.tsx`) — a SEPARATE flat query rather
 * than nesting items under a paginated `order.findMany`, same reasoning as
 * `listOrders`'s own item query (one extra round trip per relation level,
 * not per row, and this runs once per board load).
 */
export async function listBoardItems(where: Prisma.OrderItemWhereInput): Promise<BoardItemRow[]> {
  const items = await prisma.orderItem.findMany({
    where,
    select: {
      id: true,
      orderId: true,
      currentCount: true,
      targetCount: true,
      startingCount: true,
      status: true,
      workerCost: true,
      workerCostCurrency: true,
      deadline: true,
      order: { select: { orderNumber: true } },
      service: { select: { name: true, metricType: true, category: { select: { name: true } } } },
      worker: { select: { id: true, fullName: true } },
      outsourcedWorker: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: BOARD_ITEM_LIMIT,
  });

  return items.map((item) => ({
    id: item.id,
    orderId: item.orderId,
    orderNumber: item.order.orderNumber,
    serviceName: serviceLabel(item.service.name, item.service.category.name),
    metricType: item.service.metricType,
    currentCount: item.currentCount,
    targetCount: item.targetCount,
    startingCount: item.startingCount,
    status: item.status,
    worker: item.worker,
    outsourcedWorker: item.outsourcedWorker,
    workerCost: item.workerCost ? item.workerCost.toString() : null,
    workerCostCurrency: item.workerCostCurrency,
    deadline: item.deadline,
  }));
}

