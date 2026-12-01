import type { Metadata } from "next";
import { formatPay } from "@/lib/finance/format-pay";
import { WorkerTasksTable, type WorkerTaskRow } from "./worker-tasks-table";
import { safeExternalHref } from "@/lib/orders/url-normalize";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import Link from "next/link";
import { Columns3, Inbox, type LucideIcon, List, Plus, Rows3 } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";

import { buttonVariants } from "@/components/ui/button";
import { Card, PHONE_FLUSH } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { listAssignableCategories } from "@/lib/categories/queries";
import { listAssignableCustomers } from "@/lib/customers/queries";
import { listFiverrAccountOptions } from "@/lib/fiverr-accounts/queries";
import { unreadUpdatesByItem } from "@/lib/notifications/item-updates-unread.server";
import { requireScope } from "@/lib/auth/authorize";
import { listAssignableOutsourcedWorkers } from "@/lib/outsourced-workers/queries";
import { boardItemWhere, isAssignedToIdentity } from "@/lib/orders/assignment";
import {
  listAssignableWorkers,
  listBoardItems,
  listFlatOrderItems,
  listOrders,
  countOrdersByStatus,
  MAX_PAGE_SIZE,
  ORDERS_PAGE_SIZE,
  type OrderListFilters,
  type OrderScope,
} from "@/lib/orders/queries";
import { aggregateProgress } from "@/lib/orders/progress";
import { completionBlocker } from "@/lib/orders/completion";
import { STAT_KEY_LABELS } from "@/lib/services/tracked-stats";
import { orderVisibility } from "@/lib/orders/visibility";
import { listAssignableServices } from "@/lib/services/queries";
import { ORDER_ITEM_STATUS_LABELS, ORDER_STATUS_LABELS, ORDER_STATUS_VALUES } from "@/lib/orders/state-machine";
import type { OrderItemStatus } from "@/generated/prisma/client";
import { SERVICE_METRIC_TYPE_LABELS } from "@/lib/services/metric-type";
import { cn } from "@/lib/utils";
import { canTransitionItem } from "@/lib/orders/state-machine";
import { listWorkerTasks, type WorkerTask } from "@/lib/orders/worker-tasks";
import { activeMembers, sharesForItems } from "@/lib/team/queries";
import { WORKER_TASK_VIEW_LABELS, WORKER_TASK_VIEWS, type WorkerTaskView } from "@/lib/orders/worker-task-view";
import { Search } from "lucide-react";
import type { OrderStatus } from "@/generated/prisma/client";
import { OrderFilterBar } from "./order-filter-bar";
import { OrdersBoard, type BoardCard } from "./orders-board";
import { OrdersTable, type OrdersTableRow } from "./orders-table";
import { channelLinks, shortLink, toOrdersTableRows } from "./order-table-rows";
import { LoadMoreOnScroll } from "./load-more";
import { parseQuery } from "@/lib/validation/url-params";
import { OrderItemsTable } from "./order-items-table";
import { ExportItemsModal } from "./export-items-modal";

export const metadata: Metadata = { title: "Orders" };

const searchParamsSchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z
    .enum(["PENDING", "ASSIGNED", "PROCESSING", "PARTIALLY_COMPLETED", "COMPLETED", "DELIVERED", "FINALIZED", "CANCELLED"])
    // An old bookmark with a retired status just shows every order.
    .optional()
    .catch(undefined),
  source: z.enum(["FIVERR", "EXTERNAL"]).optional(),
  customer: z.uuid().optional(),
  fiverrAccount: z.uuid().optional(),
  worker: z.uuid().optional(),
  outsourcedWorker: z.uuid().optional(),
  service: z.uuid().optional(),
  category: z.uuid().optional(),
  assigned: z.enum(["1", "0"]).optional(),
  overdue: z.enum(["1"]).optional(),
  dueToday: z.enum(["1"]).optional(),
  dueThisWeek: z.enum(["1"]).optional(),
  hasLinks: z.enum(["1"]).optional(),
  // Orders with a screenshot request waiting for the team (2026-11-11).
  screenshots: z.enum(["1"]).optional(),
  link: z.string().trim().max(300).optional(),
  amountMin: z.string().trim().max(20).optional(),
  amountMax: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).catch(ORDERS_PAGE_SIZE),
  due: z.enum(["overdue"]).optional(),
  view: z.enum(["list", "board"]).catch("list"),
  // An External Worker's task tabs (2026-11-11): "To do" (pending, processing, refill) by default.
  task: z.enum(WORKER_TASK_VIEWS).catch("active"),
  // Orders / Order Items view toggle.
  mode: z.enum(["orders", "items"]).catch("orders"),
  // Filter for the Order Items view: maps to OrderItemStatus.
  itemStatus: z.enum(["PENDING", "PROCESSING", "DONE", "REFILL", "CANCELLED"]).optional().catch(undefined),
  // A task opened from its accept link (2026-11-11): shows that task's popup.
  open: z.uuid().optional().catch(undefined),
  // A task's updates opened from a notification (2026-11-11).
  updates: z.uuid().optional().catch(undefined),
});


export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const { actor, scope } = await requireScope("orders.view");

  const raw = await searchParams;
  const params = parseQuery(searchParamsSchema, raw);

  // What this actor may see — see src/lib/orders/visibility.ts. Filters and columns they may not
  // see are neither loaded nor rendered, so the names/amounts never reach their browser.
  const visibility = orderVisibility((key) => actor.permissions.has(key));
  const identity = { userId: actor.user.id, outsourcedWorkerId: actor.outsourcedWorkerId };
  const canViewAll = scope === "ALL";
  const orderScope: OrderScope = canViewAll ? { mode: "ALL" } : { mode: "ASSIGNED", ...identity };
  const isBoardView = params.view === "board";
  const isItemsMode = params.mode === "items" && !isBoardView;
  const seesSource = visibility.orderDetails && visibility.parties;
  const listFilters: OrderListFilters = {
    page: params.page,
    pageSize: params.size,
    search: params.q,
    // Order statuses depend on other workers' items, so a worker can neither
    // filter nor count by them (2026-11-03) — that would reveal those items.
    // No status param = Active view: show only in-progress statuses by default.
    status: visibility.orderDetails
      ? (params.status ?? ([...ACTIVE_STATUSES] as OrderStatus[]))
      : undefined,
    source: visibility.orderDetails ? params.source : undefined,
    // Which Fiverr profile an order came in on is for admins and employees only (2026-11-15).
    fiverrAccountId: seesSource ? params.fiverrAccount : undefined,
    customerId: params.customer,
    workerId: params.worker,
    outsourcedWorkerId: params.outsourcedWorker,
    serviceId: params.service,
    categoryId: params.category,
    assigned: params.assigned,
    overdue: params.overdue === "1" || params.due === "overdue",
    dueToday: params.dueToday === "1",
    dueThisWeek: params.dueThisWeek === "1",
    hasLinks: params.hasLinks === "1",
    // Only the team answers requests, so only they filter by them.
    screenshotRequests: visibility.allItems && params.screenshots === "1",
    linkQuery: params.link,
    // An amount filter is a side channel onto totals the actor may not see (binary-search a price).
    amountMin: visibility.prices ? params.amountMin : undefined,
    amountMax: visibility.prices ? params.amountMax : undefined,
  };
  const now = new Date();
  // A worker sees one row per task, with their pay (owner request,
  // 2026-11-03: "for outsourced worker the order item is the order").
  const showTasks = !visibility.allItems;

  // One round of queries in parallel (2026-11-16, page speed): the worker's tasks and the unread
  // badges no longer wait for the rest.
  const [result, customers, workers, outsourcedWorkers, services, categories, boardItems, statusCounts, fiverrAccounts, workerTasks, unreadByItem, flatItemsResult] = await Promise.all([
    isBoardView || showTasks || isItemsMode ? Promise.resolve(null) : listOrders(listFilters, orderScope),
    isBoardView || !visibility.pickers.customers ? Promise.resolve([]) : listAssignableCustomers(),
    isBoardView || !visibility.pickers.workers ? Promise.resolve([]) : listAssignableWorkers(),
    isBoardView || !visibility.pickers.workers ? Promise.resolve([]) : listAssignableOutsourcedWorkers(),
    isBoardView || !visibility.pickers.catalog ? Promise.resolve([]) : listAssignableServices(),
    isBoardView || !visibility.pickers.catalog ? Promise.resolve([]) : listAssignableCategories({ includeInactive: true }),
    isBoardView ? listBoardItems(boardItemWhere(identity, canViewAll)) : Promise.resolve([]),
    isBoardView || !visibility.orderDetails ? Promise.resolve(null) : countOrdersByStatus(listFilters, orderScope),
    isBoardView || !seesSource ? Promise.resolve([]) : listFiverrAccountOptions(),
    showTasks && !isBoardView ? listWorkerTasks(identity, { view: params.task, search: params.q, focusId: params.open }) : Promise.resolve(null),
    isBoardView ? Promise.resolve({} as Record<string, number>) : unreadUpdatesByItem(actor.user.id),
    isItemsMode && !showTasks
      ? listFlatOrderItems(
          { outsourcedWorkerId: params.outsourcedWorker, itemStatus: params.itemStatus ?? undefined, page: params.page, pageSize: params.size },
          orderScope,
        )
      : Promise.resolve(null),
  ]);

  const buildHref = (target: number) => {
    const url = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === "page" || value === undefined) continue;
      if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
      url.set(key, String(value));
    }
    if (target > 1) url.set("page", String(target));
    const search = url.toString();
    return search ? `/orders?${search}` : "/orders";
  };

  // Redact to this actor's own item(s) BEFORE computing the aggregate, so a
  // restricted Worker's progress bar always matches the breakdown shown in
  // their own dropdown (confirmed directly, 2026-10-05) — never the order's
  // true total, which would leak that other items/workers exist.
  // Accept from the list (owner request, 2026-11-03): only the assigned
  // worker's own pending items — the same rule as the order page's Accept.
  const canChangeItemStatus = actor.permissions.has("orders.change_status");

  // Built on the server; values the actor may not see are left out (order-table-rows.ts).
  const tableRows: OrdersTableRow[] = toOrdersTableRows(result?.rows ?? [], { identity, visibility, canChangeItemStatus, now, unreadByItem });

  // In the Active view (no status param), sort PENDING orders to the top.
  const STATUS_SORT_ORDER: Partial<Record<OrderStatus, number>> = { PENDING: 0, ASSIGNED: 1, PROCESSING: 2, PARTIALLY_COMPLETED: 3 };
  if (!params.status && visibility.orderDetails) {
    tableRows.sort((a, b) => (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99));
  }

  // Sorted and filtered by listWorkerTasks (2026-11-11): pending, then processing, then refill, oldest first.
  const taskRows: WorkerTaskRow[] = (workerTasks?.tasks ?? []).map((task) => toTaskRow(task, canChangeItemStatus, unreadByItem));

  // An outsourced worker's own team (2026-11-17): their members and each task's split, for the Team popup.
  const team =
    workerTasks && actor.outsourcedWorkerId
      ? await (async () => {
          const ids = [...workerTasks.tasks.map((t) => t.id), ...(workerTasks.focus ? [workerTasks.focus.id] : [])];
          const [members, sharesByItem] = await Promise.all([activeMembers(actor), sharesForItems(actor, ids)]);
          return { members, sharesByItem };
        })()
      : null;

  const canChangeStatus = actor.permissions.has("orders.change_status");
  const boardCards: BoardCard[] = boardItems.map((item) => {
    const asAssignedWorkerOnly =
      !canViewAll &&
      isAssignedToIdentity({ workerId: item.worker?.id ?? null, outsourcedWorkerId: item.outsourcedWorker?.id ?? null }, identity);
    const progress = aggregateProgress([{ targetCount: item.targetCount, currentCount: item.currentCount, startingCount: item.startingCount }]);
    return {
      id: item.id,
      orderId: item.orderId,
      orderNumber: item.orderNumber,
      serviceName: item.serviceName,
      assigneeLabel: item.outsourcedWorker?.name ?? item.worker?.fullName ?? "Unassigned",
      status: item.status,
      metricLabel: item.metricType ? SERVICE_METRIC_TYPE_LABELS[item.metricType].toLowerCase() : null,
      currentCount: item.currentCount,
      targetCount: item.targetCount,
      progressPercent: progress?.percent ?? null,
      // Own pay is visible to the worker too (2026-11-03).
      costLabel: (visibility.costs || asAssignedWorkerOnly) && item.workerCost ? `${item.workerCost} ${item.workerCostCurrency}` : null,
      canDrag: canChangeStatus && (canViewAll || asAssignedWorkerOnly),
      asAssignedWorkerOnly,
      requiresGuidedCancel: item.outsourcedWorker != null,
    };
  });

  const canCreate = actor.permissions.has("orders.create");

  return (
    <>
      {/* Compact header (owner request, 2026-11-15): the title on the left, the List/Board switch and
          New order on the right, no breadcrumb, description or count (the tabs already show those).
          List/Board are plain links (confirmed 2026-10-08), so the view is in the URL. */}
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-zinc-900">Orders</h1>
        <div className="flex items-center gap-2">
          {/* Orders / Order Items mode toggle — hidden for external workers who get the task view */}
          {!showTasks && (
            <nav aria-label="Orders mode" className="hidden h-9 gap-1 rounded-[9px] bg-zinc-200/60 p-1 ring-1 ring-inset ring-zinc-200/70 md:inline-flex">
              {([
                ["orders", "Orders", Rows3],
                ["items", "Items", List],
              ] as const).map(([mode, label, Icon]) => {
                const active = params.mode === mode;
                return (
                  <Link
                    key={mode}
                    href={modeHref(params, mode)}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition",
                      active
                        ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_rgba(16,24,40,0.04)]"
                        : "text-zinc-500 hover:text-zinc-800",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          )}
          {!showTasks && !isBoardView && (
            <nav aria-label="Orders view" className="hidden h-9 gap-1 rounded-[9px] bg-zinc-200/60 p-1 ring-1 ring-inset ring-zinc-200/70 md:inline-flex">
              {([
                ["list", "List", Rows3],
                ["board", "Board", Columns3],
              ] as const).map(([view, label, Icon]) => {
                const active = isBoardView === (view === "board");
                return (
                  <Link
                    key={view}
                    href={viewHref(params, view)}
                    aria-current={active ? "true" : undefined}
                    title={view === "board" ? "Drag an item to change its status" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition",
                      active
                        ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_rgba(16,24,40,0.04)]"
                        : "text-zinc-500 hover:text-zinc-800",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          )}
          {/* Export items — always visible to admins/employees */}
          {visibility.orderDetails && !showTasks && (
            <ExportItemsModal outsourcedWorkers={outsourcedWorkers.map((w) => ({ id: w.id, name: w.name }))} />
          )}
          {canCreate ? (
            <Link
              href="/orders/new"
              className={buttonVariants({ variant: "accent", className: "hidden h-9 rounded-[8px] px-3.5 text-[13px] font-semibold md:inline-flex" })}
            >
              <Plus aria-hidden="true" />
              New order
            </Link>
          ) : null}
        </div>
      </header>

      {/* Room under the list on phones so the + button never covers the last card. */}
      <div className={cn(canCreate && "max-md:pb-20")}>
        {isBoardView ? (
          boardCards.length === 0 ? (
            <Card className={SURFACE}>
              <ListEmpty icon={Columns3} title="No items to show" text="Items you may see will appear here, grouped by status." />
            </Card>
          ) : (
            <OrdersBoard cards={boardCards} />
          )
        ) : workerTasks ? (
          <div className="space-y-4">
            <WorkerTaskTabs active={params.task} search={params.q} counts={workerTasks.counts} />
            <form method="get" action="/orders" role="search" className="relative max-w-sm">
              {params.task !== "active" ? <input type="hidden" name="task" value={params.task} /> : null}
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ""}
                aria-label="Search your tasks"
                placeholder="Search by service, channel or order #"
                className="h-9 w-full rounded-[8px] border border-zinc-200 bg-white pl-9 pr-3 text-[13px] shadow-[0_1px_1px_rgba(16,24,40,0.03)] placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              />
            </form>
            <Card className={cn(SURFACE, "overflow-hidden p-0 sm:p-0", PHONE_FLUSH)}>
              {taskRows.length === 0 && !workerTasks.focus ? (
                <ListEmpty
                  icon={Inbox}
                  title={params.q ? "No tasks match your search" : params.task === "active" ? "Nothing to do right now" : "No tasks here"}
                  text={
                    params.task === "active"
                      ? "New tasks assigned to you appear here. Finished ones are under Completed."
                      : "Tasks with this status will appear here."
                  }
                />
              ) : (
                <WorkerTasksTable
                  // Remount when a notification link changes ?open= / ?updates= on this same page, so its popup opens
                  // without a refresh (2026-11-12): popups start from these props.
                  key={`${params.open ?? ""}|${params.updates ?? ""}`}
                  rows={taskRows}
                  focus={workerTasks.focus ? toTaskRow(workerTasks.focus, canChangeItemStatus, unreadByItem) : null}
                  openUpdatesId={params.updates ?? null}
                  team={team}
                />
              )}
            </Card>
          </div>
        ) : isItemsMode && flatItemsResult ? (
          <div className="space-y-4">
            <ItemStatusTabs params={params} />
            <OrderFilterBar
              initialSearch={params.q ?? ""}
              customers={[]}
              fiverrAccounts={[]}
              workers={[]}
              outsourcedWorkers={outsourcedWorkers.map((w) => ({ id: w.id, label: w.name }))}
              services={[]}
              categories={[]}
              showSource={false}
              showRequests={false}
            />
            <OrderItemsTable rows={flatItemsResult.rows} />
            {flatItemsResult.page === 1 ? (
              <LoadMoreOnScroll
                shown={flatItemsResult.rows.length}
                total={flatItemsResult.total}
                nextHref={sizeHref(params, Math.min(MAX_PAGE_SIZE, params.size + ORDERS_PAGE_SIZE))}
                atMax={params.size >= MAX_PAGE_SIZE}
                nextPageHref={buildHref(2)}
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {statusCounts ? <StatusTabs params={params} counts={statusCounts} /> : null}

            <OrderFilterBar
              initialSearch={params.q ?? ""}
              customers={customers.map((c) => ({ id: c.id, label: c.name }))}
              fiverrAccounts={fiverrAccounts.map((a) => ({ id: a.id, label: a.isActive ? a.name : `${a.name} (inactive)` }))}
              workers={workers.map((w) => ({ id: w.id, label: w.fullName }))}
              outsourcedWorkers={outsourcedWorkers.map((w) => ({ id: w.id, label: w.name }))}
              services={services.map((s) => ({ id: s.id, label: s.name }))}
              categories={categories.map((c) => ({ id: c.id, label: c.name }))}
              showSource={visibility.orderDetails}
              showRequests={visibility.allItems}
            />

            <Card className={cn(SURFACE, "overflow-hidden p-0 sm:p-0", PHONE_FLUSH)}>
              {tableRows.length === 0 ? (
                <ListEmpty
                  icon={Inbox}
                  title="No orders found"
                  text="Try changing the filters, or create a new order."
                  action={
                    canCreate ? (
                      <Link
                        href="/orders/new"
                        className={buttonVariants({ variant: "accent", className: "h-9 rounded-[8px] px-3.5 text-[13px] font-semibold" })}
                      >
                        <Plus aria-hidden="true" />
                        New order
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <OrdersTable canPostUpdates={visibility.allItems} canDelete={actor.permissions.has("orders.delete")} rows={tableRows} showCustomer={visibility.parties} showAmount={visibility.prices} />
                  {result!.page === 1 ? (
                    <LoadMoreOnScroll
                      shown={tableRows.length}
                      total={result!.total}
                      nextHref={sizeHref(params, Math.min(MAX_PAGE_SIZE, params.size + ORDERS_PAGE_SIZE))}
                      atMax={params.size >= MAX_PAGE_SIZE}
                      nextPageHref={buildHref(2)}
                    />
                  ) : null}
                  <div className={cn("border-t border-zinc-100 px-5 pb-4", result!.page === 1 && "hidden md:block")}>
                    <Pagination
                      page={result!.page}
                      pageCount={result!.pageCount}
                      total={result!.total}
                      itemLabel="order"
                      buildHref={buildHref}
                    />
                  </div>
                </>
              )}
            </Card>
          </div>
        )}
      </div>

      {canCreate ? (
        <Link
          href="/orders/new"
          aria-label="New order"
          className="fixed bottom-5 right-5 z-30 grid size-14 place-items-center rounded-full bg-indigo-600 text-white shadow-[0_10px_30px_-8px_rgba(79,70,229,0.6)] transition active:scale-95 md:hidden"
        >
          <Plus aria-hidden="true" className="size-6" />
        </Link>
      ) : null}
    </>
  );
}

/** Raised white surface shared with the New Order page and dashboard. */

const SURFACE = "border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)]";

function ListEmpty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-zinc-100 text-zinc-500">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-zinc-900">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] text-zinc-500">{text}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/** Active-view statuses — shown together under the default "Active" tab. */
const ACTIVE_STATUSES: ReadonlyArray<OrderStatus> = ["PENDING", "ASSIGNED", "PROCESSING", "PARTIALLY_COMPLETED"];

/** All statuses in display order — each gets its own individual tab after the Active group. */
const ALL_STATUS_TABS: ReadonlyArray<OrderStatus> = ["PENDING", "ASSIGNED", "PROCESSING", "PARTIALLY_COMPLETED", "COMPLETED", "DELIVERED", "FINALIZED", "IN_REVISION", "CANCELLED"];

/**
 * Status views as tabs with live counts. "Active" (the default) groups
 * the in-progress statuses; each terminal status has its own tab.
 */
function StatusTabs({
  params,
  counts,
}: {
  params: Record<string, unknown>;
  counts: { total: number; byStatus: Partial<Record<OrderStatus, number>> };
}) {
  const selectedStatus = (params.status as OrderStatus | undefined) ?? null;
  const isActivTab = selectedStatus === null || ACTIVE_STATUSES.includes(selectedStatus as OrderStatus);
  const activeCount = ACTIVE_STATUSES.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0);
  const pendingCount = counts.byStatus["PENDING"] ?? 0;

  const terminalTabs = ALL_STATUS_TABS.map((status) => ({
    key: status,
    label: ORDER_STATUS_LABELS[status],
    count: counts.byStatus[status] ?? 0,
  })).filter((tab) => tab.count > 0 || tab.key === selectedStatus);

  return (
    <nav aria-label="Order status" className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      <ul className="flex w-max min-w-full gap-1 border-b border-zinc-200/80">
        {/* Active tab — default view */}
        <li>
          <Link
            href={statusHref(params, null)}
            aria-current={isActivTab ? "true" : undefined}
            className={cn(
              "relative -mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 md:h-10",
              isActivTab
                ? "border-indigo-600 text-zinc-900"
                : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900",
            )}
          >
            Active
            <span
              className={cn(
                "relative inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
                isActivTab ? "bg-indigo-600 text-white" : "bg-zinc-200/70 text-zinc-600",
              )}
            >
              {activeCount}
              {pendingCount > 0 && (
                <span className="absolute -right-1 -top-1 size-2 animate-pulse rounded-full bg-blue-500 ring-2 ring-white" aria-hidden="true" />
              )}
            </span>
          </Link>
        </li>

        {/* Terminal status tabs */}
        {terminalTabs.map((tab) => {
          const isActive = tab.key === selectedStatus;
          return (
            <li key={tab.key}>
              <Link
                href={statusHref(params, tab.key)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "relative -mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 md:h-10",
                  isActive
                    ? "border-indigo-600 text-zinc-900"
                    : cn("border-transparent hover:border-zinc-300 hover:text-zinc-900", tab.count === 0 ? "text-zinc-400" : "text-zinc-500"),
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
                    isActive ? "bg-indigo-600 text-white" : "bg-zinc-200/70 text-zinc-600",
                  )}
                >
                  {tab.count}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function statusHref(params: Record<string, unknown>, status: OrderStatus | null): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "status" || key === "page" || key === "view" || value === undefined) continue;
    if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
    url.set(key, String(value));
  }
  if (status) url.set("status", status);
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}

/** Same filters, page 1, `size` rows: "load more" on phones grows the first page. */
function sizeHref(params: Record<string, unknown>, size: number): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "page" || key === "size" || value === undefined) continue;
    if (key === "view" && value === "list") continue;
    if (key === "task" && value === "active") continue;
    url.set(key, String(value));
  }
  if (size !== ORDERS_PAGE_SIZE) url.set("size", String(size));
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}

function viewHref(params: Record<string, unknown>, view: "list" | "board"): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "view" || key === "page" || value === undefined) continue;
    if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
    url.set(key, String(value));
  }
  if (view !== "list") url.set("view", view);
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}

function modeHref(params: Record<string, unknown>, mode: "orders" | "items"): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "mode" || key === "page" || key === "itemStatus" || key === "status" || value === undefined) continue;
    if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
    url.set(key, String(value));
  }
  if (mode !== "orders") url.set("mode", mode);
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}

const ITEM_STATUS_TAB_VALUES: ReadonlyArray<OrderItemStatus> = ["PENDING", "PROCESSING", "REFILL", "DONE", "CANCELLED"];

function ItemStatusTabs({ params }: { params: Record<string, unknown> }) {
  const selected = (params.itemStatus as OrderItemStatus | undefined) ?? null;
  return (
    <nav aria-label="Item status" className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      <ul className="flex w-max min-w-full gap-1 border-b border-zinc-200/80">
        <li>
          <Link
            href={itemStatusHref(params, null)}
            aria-current={selected === null ? "true" : undefined}
            className={cn(
              "relative -mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 md:h-10",
              selected === null ? "border-indigo-600 text-zinc-900" : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900",
            )}
          >
            All
          </Link>
        </li>
        {ITEM_STATUS_TAB_VALUES.map((status) => {
          const isActive = status === selected;
          return (
            <li key={status}>
              <Link
                href={itemStatusHref(params, status)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "relative -mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 md:h-10",
                  isActive ? "border-indigo-600 text-zinc-900" : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900",
                )}
              >
                {ORDER_ITEM_STATUS_LABELS[status]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function itemStatusHref(params: Record<string, unknown>, status: OrderItemStatus | null): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "itemStatus" || key === "page" || value === undefined) continue;
    if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
    url.set(key, String(value));
  }
  if (status) url.set("itemStatus", status);
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}


/** Delivered = current − starting (never below 0, may pass required); required = target − starting. */
function deliveredOf(task: { startingCount: number | null; currentCount: number | null; targetCount: number | null }): {
  delivered: number | null;
  required: number | null;
} {
  if (task.targetCount === null) return { delivered: null, required: null };
  const start = Math.max(0, task.startingCount ?? 0);
  return {
    delivered: Math.max(0, (task.currentCount ?? start) - start),
    required: Math.max(0, task.targetCount - start),
  };
}

/** One task row for an External Worker (2026-11-11). Accept on pending; Complete on processing and refill. */
function toTaskRow(task: WorkerTask, canChangeItemStatus: boolean, unreadByItem: Record<string, number> = {}): WorkerTaskRow {
  const progress = aggregateProgress([{ targetCount: task.targetCount, currentCount: task.currentCount, startingCount: task.startingCount }]);
  const channelStats = task.metricType === "SUBSCRIBERS" || task.metricType === "WATCH_HOURS" || task.metricType === "FOLLOWERS";
  return {
    id: task.id,
    orderId: task.orderId,
    orderNumber: task.orderNumber,
    unreadUpdates: unreadByItem[task.id] ?? 0,
    serviceName: task.serviceName,
    serviceTitle: task.serviceTitle,
    categoryName: task.categoryName,
    categoryImageUrl: task.categoryImageUrl,
    channel: channelLinks([{ link: task.channelLink, title: null }])[0] ?? null,
    channelTitle: task.channelTitle,
    isYoutube: task.channelLink ? /youtube\.com|youtu\.be/i.test(task.channelLink) : false,
    studioUrl: task.studioUrl,
    channelIdUrl: task.channelIdUrl,
    isWatchHours: task.metricType === "WATCH_HOURS",
    metricType: task.metricType,
    // A done task waits for the team to accept the delivery (2026-11-12).
    statusLabel: task.status === "DONE" ? (task.deliveryAccepted ? "Accepted" : "Awaiting acceptance") : ORDER_ITEM_STATUS_LABELS[task.status],
    statusTone: task.status === "DONE" && !task.deliveryAccepted ? "warning" : ITEM_STATUS_TONE[task.status],
    isRefill: task.status === "REFILL",
    canAccept: canChangeItemStatus && task.status === "PENDING",
    canComplete:
      canChangeItemStatus && task.status !== "PENDING" && canTransitionItem(task.status, "DONE", { asAssignedWorkerOnly: true }),
    // Complete stays off until YouTube shows the target (2026-11-12).
    completeBlocker: completionBlocker({
      metricType: task.metricType,
      categoryName: task.categoryName,
      currentCount: task.currentCount,
      targetCount: task.targetCount,
    }),
    // Updates thread (2026-11-11): the count, a note, screenshots. The count itself needs the task accepted (checked on post).
    // Before accepting: only Accept / Reject (2026-11-12).
    canPostUpdate: canChangeItemStatus && (task.status === "PROCESSING" || task.status === "REFILL" || task.status === "DONE"),
    updateCount: task.updateCount,
    hasOpenRequest: task.hasOpenRequest,
    hasWithdrawRequest: task.hasWithdrawRequest,
    assignedAt: task.assignedAt,
    finishedAt: task.finishedAt,
    deadline: task.deadline,
    finished: task.status === "DONE" || task.status === "CANCELLED",
    metricLabel: task.metricType ? SERVICE_METRIC_TYPE_LABELS[task.metricType].toLowerCase() : null,
    startingCount: task.startingCount,
    currentCount: task.currentCount,
    targetCount: task.targetCount,
    progressPercent: progress?.percent ?? null,
    // Progress as the worker sees it: what they delivered since the task started, out of what was asked (2026-11-11).
    ...deliveredOf(task),
    earningsLabel: task.workerCost ? `${task.workerPaid ? "Paid " : ""}${formatPay(task.workerCost, task.workerCostCurrency)}` : null,
    description: task.description,
    stats: task.stats
      ? // Only what the service follows (2026-11-13).
        task.trackedStats.map((key) => ({
          label: key === "views" && channelStats ? "Total views" : STAT_KEY_LABELS[key],
          value: task.stats![key],
        }))
      : null,
    statsAt: task.stats?.at ?? null,
    links: task.links.flatMap((link) => {
      const href = safeExternalHref(link.url);
      return href ? [{ id: link.id, href, label: link.label || shortLink(href) }] : [];
    }),
  };
}

/** An External Worker's task tabs with counts (2026-11-11). "To do" is the default; Completed and Cancelled sit apart. */
function WorkerTaskTabs({
  active,
  search,
  counts,
}: {
  active: WorkerTaskView;
  search: string | undefined;
  counts: Record<WorkerTaskView, number>;
}) {
  return (
    <nav aria-label="Task status" className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max min-w-full gap-1 border-b border-zinc-200/80">
        {WORKER_TASK_VIEWS.map((view) => {
          const isActive = active === view;
          const url = new URLSearchParams();
          if (view !== "active") url.set("task", view);
          if (search) url.set("q", search);
          const query = url.toString();
          return (
            <li key={view} className={view === "done" ? "ml-auto" : undefined}>
              <Link
                href={query ? `/orders?${query}` : "/orders"}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "relative -mb-px inline-flex h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 md:h-10 text-[13px] font-medium transition-colors",
                  isActive ? "border-indigo-600 text-zinc-900" : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900",
                )}
              >
                {WORKER_TASK_VIEW_LABELS[view]}
                <span
                  className={cn(
                    "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
                    isActive ? "bg-indigo-600 text-white" : "bg-zinc-200/70 text-zinc-600",
                  )}
                >
                  {counts[view]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
