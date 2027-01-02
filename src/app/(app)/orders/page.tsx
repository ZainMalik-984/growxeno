import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/ui/page";
import { formatPay } from "@/lib/finance/format-pay";
import { WorkerTasksTable, type WorkerTaskRow } from "./worker-tasks-table";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import Link from "next/link";
import { Inbox, type LucideIcon, List, Plus, Rows3 } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";

import { buttonVariants } from "@/components/ui/button";
import { Card, PHONE_FLUSH } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { listAssignableCategories } from "@/lib/categories/queries";
import { listFiverrAccountOptions } from "@/lib/fiverr-accounts/queries";
import { unreadUpdatesByItem } from "@/lib/notifications/item-updates-unread.server";
import { requireScope } from "@/lib/auth/authorize";
import { listAssignableOutsourcedWorkers } from "@/lib/outsourced-workers/queries";
import {
  listAssignableWorkers,
  listFlatOrderItems,
  listOrders,
  getOrderItemRows,
  countOrdersByStatus,
  MAX_PAGE_SIZE,
  ORDERS_PAGE_SIZE,
  type OrderItemRow,
  type OrderListFilters,
  type OrderScope,
} from "@/lib/orders/queries";
import { aggregateProgress } from "@/lib/orders/progress";
import { completionBlocker } from "@/lib/orders/completion";
import { STAT_KEY_LABELS } from "@/lib/services/tracked-stats";
import { orderVisibility, seesInternalAlerts } from "@/lib/orders/visibility";
import { allowedItemExtraFilters } from "@/lib/orders/item-filters";
import { ALERT_AUDIENCES, ALERT_LEVELS, type AlertFilter } from "@/lib/orders/alert-rules";
import { listAssignableServices, listServicesForOrderPicker } from "@/lib/services/queries";
import { getWorkloads } from "@/lib/outsourced-workers/workload-queries";
import { EMPTY_WORKLOAD } from "@/lib/outsourced-workers/workload";
import { isAssignedToIdentity } from "@/lib/orders/assignment";
import { ORDER_ITEM_STATUS_LABELS, ORDER_STATUS_LABELS, ORDER_STATUS_VALUES } from "@/lib/orders/state-machine";
import type { OrderItemStatus } from "@/generated/prisma/client";
import { SERVICE_METRIC_TYPE_LABELS } from "@/lib/services/metric-type";
import { cn } from "@/lib/utils";
import { canTransitionItem } from "@/lib/orders/state-machine";
import { listWorkerTasks, type WorkerTask } from "@/lib/orders/worker-tasks";
import { boardItemWhere } from "@/lib/orders/assignment";
import { taskLinkState } from "@/lib/orders/assignment-message";
import { prisma } from "@/lib/db/prisma";
import { redirect } from "next/navigation";
import { activeMembers, sharesForItems } from "@/lib/team/queries";
import { WORKER_TASK_VIEW_LABELS, WORKER_TASK_VIEWS, type WorkerTaskView } from "@/lib/orders/worker-task-view";
import { Search } from "lucide-react";
import type { OrderStatus } from "@/generated/prisma/client";
import { OrderFilterBar } from "./order-filter-bar";
import { OrdersTable, type OrdersTableRow } from "./orders-table";
import { channelLinks, toOrdersTableRows } from "./order-table-rows";
import { LoadMoreOnScroll } from "./load-more";
import { parseQuery } from "@/lib/validation/url-params";
import { OrderItemsTable } from "./order-items-table";
import { ExportItemsModal } from "./export-items-modal";

export const metadata: Metadata = { title: "Orders" };

const searchParamsSchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z
    .enum(["ACTIVE", "ALL", "PENDING", "ASSIGNED", "PROCESSING", "PARTIALLY_COMPLETED", "COMPLETED", "DELIVERED", "FINALIZED", "CANCELLED"])
    // An old bookmark with a retired status just shows every order.
    .optional()
    .catch(undefined),
  source: z.enum(["FIVERR", "EXTERNAL"]).optional(),
  fiverrAccount: z.uuid().optional(),
  worker: z.uuid().optional(),
  outsourcedWorker: z.uuid().optional(),
  service: z.uuid().optional(),
  category: z.uuid().optional(),
  // Set by the dashboard's links; the filter bar shows them as removable pills.
  assigned: z.enum(["0"]).optional().catch(undefined),
  overdue: z.enum(["1"]).optional(),
  dueThisWeek: z.enum(["1"]).optional(),
  // Orders with a screenshot request waiting for the team (2026-11-11).
  screenshots: z.enum(["1"]).optional(),
  // Orders, or their items, with an open alert (2027-01-02). The team only.
  alert: z.enum(["1"]).optional().catch(undefined),
  // Narrow it further; ignored while `alert` is off.
  alertLevel: z.enum(ALERT_LEVELS).optional().catch(undefined),
  alertAudience: z.enum(ALERT_AUDIENCES).optional().catch(undefined),
  // By deadline or order date (2026-12-25); newest orders first when absent.
  sort: z.enum(["deadline", "-deadline", "date", "-date"]).optional().catch(undefined),
  amountMin: z.string().trim().max(20).optional(),
  amountMax: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).catch(ORDERS_PAGE_SIZE),
  due: z.enum(["overdue"]).optional(),
  // An External Worker's task tabs (2026-11-11): "To do" (pending, processing, refill) by default.
  task: z.enum(WORKER_TASK_VIEWS).catch("active"),
  // Orders / Order Items view toggle.
  mode: z.enum(["orders", "items"]).catch("orders"),
  // Filter for the Order Items view: maps to OrderItemStatus.
  itemStatus: z.enum(["PENDING", "PROCESSING", "DONE", "REFILL", "CANCELLED"]).optional().catch(undefined),
  // Items view: whether the worker's pay for the item is marked as paid.
  pay: z.enum(["paid", "unpaid"]).optional().catch(undefined),
  // A task opened from its accept link (2026-11-11): shows that task's popup.
  open: z.uuid().optional().catch(undefined),
  // Which assignment that link was sent for (2026-12-20); see taskLinkState.
  a: z.coerce.number().int().positive().optional().catch(undefined),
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
  const isItemsMode = params.mode === "items";
  // Alerts are the team's; for anyone else the filter is ignored, so it can't be used to probe them.
  const seesAlerts = seesInternalAlerts(visibility, identity);
  const alertFilter: AlertFilter | undefined = seesAlerts && params.alert === "1" ? { level: params.alertLevel, audience: params.alertAudience } : undefined;
  // Searching or filtering by alert looks through every status: an alert can sit on a delivered order.
  const spansStatuses = Boolean(params.q || alertFilter);
  // No status in the URL: the Active tab, unless it spans every status.
  const statusView: StatusView = params.status ?? (spansStatuses ? "ALL" : "ACTIVE");
  const seesSource = visibility.orderDetails && visibility.parties;
  const listFilters: OrderListFilters = {
    page: params.page,
    pageSize: params.size,
    // Each further page is added under the ones before it.
    expand: true,
    search: params.q,
    // Order statuses depend on other workers' items, so a worker can neither
    // filter nor count by them (2026-11-03) — that would reveal those items.
    // No status param = Active view: show only in-progress statuses by default.
    status: visibility.orderDetails
      ? statusView === "ALL"
        ? undefined
        : statusView === "ACTIVE"
          ? ([...ACTIVE_STATUSES] as OrderStatus[])
          : statusView
      : undefined,
    source: visibility.orderDetails ? params.source : undefined,
    // Which Fiverr profile an order came in on is for admins and employees only (2026-11-15).
    fiverrAccountId: seesSource ? params.fiverrAccount : undefined,
    workerId: params.worker,
    outsourcedWorkerId: params.outsourcedWorker,
    serviceId: params.service,
    categoryId: params.category,
    assigned: params.assigned,
    overdue: params.overdue === "1" || params.due === "overdue",
    dueThisWeek: params.dueThisWeek === "1",
    // Only the team answers requests, so only they filter by them.
    screenshotRequests: visibility.allItems && params.screenshots === "1",
    alert: alertFilter,
    // The order's own deadline is an order detail, so only those who may see it sort by it.
    sort: visibility.orderDetails ? params.sort : undefined,
    // An amount filter is a side channel onto totals the actor may not see (binary-search a price).
    amountMin: visibility.prices ? params.amountMin : undefined,
    amountMax: visibility.prices ? params.amountMax : undefined,
  };
  // The Items view and its export narrow by these too.
  const itemExtras = allowedItemExtraFilters(listFilters, visibility);
  const now = new Date();
  const deadlineDirection = params.sort === "deadline" || params.sort === "-deadline" ? params.sort : null;
  const dateDirection = params.sort === "date" || params.sort === "-date" ? params.sort : null;
  // A worker sees one row per task, with their pay (owner request,
  // 2026-11-03: "for outsourced worker the order item is the order").
  const showTasks = !visibility.allItems;

  // A task link opened by someone on the team goes to that task's order.
  let linkState: "open" | "expired" | "unavailable" = "open";
  if (params.open && !showTasks) {
    const target = await prisma.orderItem.findFirst({
      where: { AND: [{ id: params.open }, boardItemWhere(identity, canViewAll)] },
      select: { orderId: true },
    });
    if (target) redirect(`/orders/${target.orderId}`);
    linkState = "unavailable";
  }

  // What the Items tab's row menus may do: the same as on the order page.
  const itemsTab = isItemsMode && !showTasks;
  const canEdit = actor.permissions.has("orders.edit");
  const canAssign = actor.permissions.has("orders.assign");

  // One round of queries in parallel (2026-11-16, page speed): the worker's tasks and the unread
  // badges no longer wait for the rest.
  const [result, workers, outsourcedWorkers, services, categories, statusCounts, fiverrAccounts, workerTasks, unreadByItem, flatItemsResult, pickerServices, workloads] = await Promise.all([
    showTasks || isItemsMode ? Promise.resolve(null) : listOrders(listFilters, orderScope),
    !visibility.pickers.workers ? Promise.resolve([]) : listAssignableWorkers(),
    !visibility.pickers.workers ? Promise.resolve([]) : listAssignableOutsourcedWorkers(),
    !visibility.pickers.catalog ? Promise.resolve([]) : listAssignableServices(),
    !visibility.pickers.catalog ? Promise.resolve([]) : listAssignableCategories({ includeInactive: true }),
    !visibility.orderDetails ? Promise.resolve(null) : countOrdersByStatus(listFilters, orderScope),
    !seesSource ? Promise.resolve([]) : listFiverrAccountOptions(),
    showTasks ? listWorkerTasks(identity, { view: params.task, search: params.q, focusId: params.open }) : Promise.resolve(null),
    unreadUpdatesByItem(actor.user.id),
    isItemsMode && !showTasks
      ? listFlatOrderItems(
          {
            search: params.q,
            outsourcedWorkerId: params.outsourcedWorker,
            itemStatus: params.itemStatus ?? undefined,
            // What workers are paid is a cost: only those who may see it filter by it.
            workerPay: visibility.costs ? params.pay : undefined,
            alert: alertFilter,
            ...itemExtras,
            page: params.page,
            pageSize: params.size,
            expand: true,
          },
          orderScope,
        ).then(async (flat) => ({ ...flat, details: await getOrderItemRows(flat.rows.map((row) => row.id)) }))
      : Promise.resolve(null),
    itemsTab && canEdit ? listServicesForOrderPicker() : Promise.resolve([]),
    itemsTab && canAssign ? getWorkloads() : Promise.resolve(new Map()),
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

  // In the Active view (no status param), sort PENDING orders to the top — within
  // each page, so a further page lands underneath instead of reshuffling the rows.
  const STATUS_SORT_ORDER: Partial<Record<OrderStatus, number>> = { PENDING: 0, ASSIGNED: 1, PROCESSING: 2, PARTIALLY_COMPLETED: 3 };
  if (statusView === "ACTIVE" && visibility.orderDetails && !listFilters.sort) {
    for (let start = 0; start < tableRows.length; start += params.size) {
      const sorted = tableRows.slice(start, start + params.size).sort((a, b) => (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99));
      tableRows.splice(start, sorted.length, ...sorted);
    }
  }

  // A worker's link opens the popup only while it still stands for their task.
  if (params.open && workerTasks) linkState = taskLinkState(workerTasks.focus, params.a);
  const focusTask = linkState === "open" ? (workerTasks?.focus ?? null) : null;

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

  const canCreate = actor.permissions.has("orders.create");

  // The same filter panel on the Orders and Items views.
  const filterOptions = {
    fiverrAccounts: fiverrAccounts.map((a) => ({ id: a.id, label: a.isActive ? a.name : `${a.name} (inactive)` })),
    workers: workers.map((w) => ({ id: w.id, label: w.fullName })),
    outsourcedWorkers: outsourcedWorkers.map((w) => ({ id: w.id, label: w.name })),
    services: services.map((s) => ({ id: s.id, label: s.name, group: s.categoryName, metric: s.metricType })),
    categories: categories.map((c) => ({ id: c.id, label: c.name, imageUrl: c.imageUrl })),
    showSource: visibility.orderDetails,
    showRequests: visibility.allItems,
    showAlerts: seesAlerts,
  };

  return (
    <>
      {/* Compact header (owner request, 2026-11-15): the title on the left, the List/Board switch and
          New order on the right, no description or count (the tabs already show those).
          List/Board are plain links (confirmed 2026-10-08), so the view is in the URL. */}
      <Breadcrumbs items={[{ label: "Operations" }, { label: "Orders" }]} />
      <header className="mb-3 flex items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-zinc-900 md:text-xl">Orders</h1>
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
          {/* Export items — always visible to admins/employees */}
          {visibility.orderDetails && !showTasks && (
            <ExportItemsModal
              outsourcedWorkers={outsourcedWorkers.map((w) => ({ id: w.id, name: w.name }))}
              showPay={visibility.costs}
              showAlerts={seesAlerts}
              screen={
                isItemsMode
                  ? { search: params.q, itemStatus: params.itemStatus, outsourcedWorkerId: params.outsourcedWorker, pay: visibility.costs ? params.pay : undefined, alert: alertFilter, more: itemExtras }
                  : null
              }
            />
          )}
          {canCreate ? (
            <Link
              href="/orders/new"
              // Phones have the round + button instead. `cn` so that `hidden` beats the button's own `inline-flex`.
              className={cn(buttonVariants({ variant: "accent" }), "hidden h-9 rounded-[8px] px-3.5 text-[13px] font-semibold md:inline-flex")}
            >
              <Plus aria-hidden="true" />
              New order
            </Link>
          ) : null}
        </div>
      </header>

      {linkState === "open" ? null : (
        <p role="status" className="mb-4 rounded-[10px] bg-amber-50 px-4 py-3 text-[13px] text-amber-900 ring-1 ring-inset ring-amber-200">
          {linkState === "expired"
            ? "This link is out of date. Open the newest message, or find the task in your list."
            : "This task isn't available to you."}
        </p>
      )}

      {/* Room under the list on phones so the + button never covers the last card. */}
      <div className={cn(canCreate && "max-md:pb-20")}>
        {workerTasks ? (
          <div className="space-y-4 md:space-y-3">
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
              {taskRows.length === 0 && !focusTask ? (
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
                  focus={focusTask ? toTaskRow(focusTask, canChangeItemStatus, unreadByItem) : null}
                  openUpdatesId={params.updates ?? null}
                  team={team}
                />
              )}
            </Card>
          </div>
        ) : isItemsMode && flatItemsResult ? (
          <div className="space-y-4 md:space-y-3">
            <ItemStatusTabs params={params} />
            <OrderFilterBar initialSearch={params.q ?? ""} {...filterOptions} showPay={visibility.costs} />
            <OrderItemsTable
              rows={visibility.costs ? flatItemsResult.rows : flatItemsResult.rows.map((row) => ({ ...row, workerPaid: false }))}
              details={visibility.costs ? flatItemsResult.details : withoutCosts(flatItemsResult.details, identity)}
              actions={{
                services: pickerServices,
                outsourcedWorkers: canAssign ? outsourcedWorkers.map((w) => ({ ...w, workload: workloads.get(w.id) ?? EMPTY_WORKLOAD })) : [],
                currentUserId: actor.user.id,
                currentOutsourcedWorkerId: actor.outsourcedWorkerId,
                canCreate,
                canEdit,
                canAssign,
                canChangeStatus: canChangeItemStatus,
                canViewAll,
                showCosts: visibility.costs,
                canMarkPaid: actor.permissions.has("finance.worker_payments.manage"),
              }}
              unreadByItem={unreadByItem}
              footer={<ListPager result={flatItemsResult} shown={flatItemsResult.rows.length} noun="item" buildHref={buildHref} />}
            />
          </div>
        ) : (
          <div className="space-y-4 md:space-y-3">
            {statusCounts ? <StatusTabs params={params} counts={statusCounts} view={statusView} spansStatuses={spansStatuses} /> : null}

            <OrderFilterBar initialSearch={params.q ?? ""} {...filterOptions} showSort={visibility.orderDetails} />

            {/* On phones the orders are cards of their own, so the surface around them steps aside. */}
            <Card className={cn(SURFACE, "overflow-hidden p-0 sm:p-0", tableRows.length === 0 ? PHONE_FLUSH : "max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none")}>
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
                  <OrdersTable cards canPostUpdates={visibility.allItems} canDelete={actor.permissions.has("orders.delete")} rows={tableRows} showCustomer={visibility.parties} showAmount={visibility.prices} deadlineSort={visibility.orderDetails ? { direction: deadlineDirection, href: sortHref(params, deadlineDirection === null ? "deadline" : deadlineDirection === "deadline" ? "-deadline" : null) } : undefined} orderDateSort={visibility.orderDetails ? { direction: dateDirection, href: sortHref(params, dateDirection === null ? "date" : dateDirection === "date" ? "-date" : null) } : undefined} />
                  <ListPager result={result!} shown={tableRows.length} noun="order" buildHref={buildHref} />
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

/** As on the order page: a worker's pay reaches only those who see costs, or the worker themself. */
function withoutCosts(details: Record<string, OrderItemRow>, identity: { userId: string; outsourcedWorkerId: string | null }): Record<string, OrderItemRow> {
  return Object.fromEntries(
    Object.entries(details).map(([id, item]) => {
      const own = isAssignedToIdentity({ workerId: item.worker?.id ?? null, outsourcedWorkerId: item.outsourcedWorker?.id ?? null }, identity);
      return [id, own ? item : { ...item, workerCost: null, workerPaidAt: null }];
    }),
  );
}

/** Under a list: phones load the next page on scroll; wider screens get the pager. */
function ListPager({
  result,
  shown,
  noun,
  buildHref,
}: {
  result: { page: number; pageCount: number; total: number };
  shown: number;
  noun: "order" | "item";
  buildHref: (page: number) => string;
}) {
  return (
    <>
      <LoadMoreOnScroll shown={shown} total={result.total} nextHref={buildHref(result.page + 1)} noun={noun} />
      <div className="hidden border-t border-zinc-100 px-5 pb-4 md:block">
        <Pagination page={Math.min(result.page, result.pageCount)} pageCount={result.pageCount} total={result.total} itemLabel={noun} buildHref={buildHref} keepScroll />
      </div>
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
type StatusView = OrderStatus | "ACTIVE" | "ALL";

/**
 * Status tabs: the underline tabs stay on phones; from md up they are compact
 * pills that wrap instead of scrolling (owner request, 2026-12-24).
 */
const TAB_BASE =
  "relative -mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 md:mb-0 md:h-8 md:rounded-full md:border-b-0 md:px-3";
const tabClass = (active: boolean, muted = false) =>
  cn(
    TAB_BASE,
    active
      ? "border-indigo-600 text-zinc-900 md:bg-zinc-900 md:text-white"
      : cn("border-transparent hover:border-zinc-300 hover:text-zinc-900 md:hover:bg-zinc-100", muted ? "text-zinc-400" : "text-zinc-500"),
  );
const tabCountClass = (active: boolean) =>
  cn(
    "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
    active ? "bg-indigo-600 text-white md:bg-white/20" : "bg-zinc-200/70 text-zinc-600 md:bg-zinc-200/60",
  );
// From md: one line, no scrollbar; the last tabs fade out at the edge when there are more than fit.
const TAB_NAV =
  "-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] md:mx-0 md:p-0 md:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden";
const TAB_LIST = "flex w-max min-w-full gap-1 border-b border-zinc-200/80 md:gap-1 md:border-b-0 md:pr-8";

function StatusTabs({
  params,
  counts,
  view,
  spansStatuses,
}: {
  params: Record<string, unknown>;
  view: StatusView;
  /** Searching or filtering by alert: an "All" tab appears. */
  spansStatuses: boolean;
  counts: { total: number; byStatus: Partial<Record<OrderStatus, number>> };
}) {
  const selectedStatus = view === "ACTIVE" || view === "ALL" ? null : view;
  const isActivTab = view === "ACTIVE";
  const activeCount = ACTIVE_STATUSES.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0);
  const pendingCount = counts.byStatus["PENDING"] ?? 0;

  const terminalTabs = ALL_STATUS_TABS.map((status) => ({
    key: status,
    label: ORDER_STATUS_LABELS[status],
    count: counts.byStatus[status] ?? 0,
  })).filter((tab) => tab.count > 0 || tab.key === selectedStatus);

  return (
    <nav aria-label="Order status" className={TAB_NAV}>
      <ul className={TAB_LIST}>
        {/* Active tab — default view */}
        <li>
          <Link
            href={statusHref(params, spansStatuses ? "ACTIVE" : null)}
            aria-current={isActivTab ? "true" : undefined}
            className={tabClass(isActivTab)}
          >
            Active
            <span className={cn(tabCountClass(isActivTab), "relative inline-flex items-center justify-center")}>
              {activeCount}
              {pendingCount > 0 && (
                <span className="absolute -right-1 -top-1 size-2 animate-pulse rounded-full bg-blue-500 ring-2 ring-white" aria-hidden="true" />
              )}
            </span>
          </Link>
        </li>

        {/* A search or alert filter spans every status; this tab says so. */}
        {spansStatuses ? (
          <li>
            <Link
              href={statusHref(params, "ALL")}
              aria-current={view === "ALL" ? "true" : undefined}
              className={tabClass(view === "ALL")}
            >
              All
              <span className={tabCountClass(view === "ALL")}>{counts.total}</span>
            </Link>
          </li>
        ) : null}

        {/* Terminal status tabs */}
        {terminalTabs.map((tab) => {
          const isActive = tab.key === selectedStatus;
          return (
            <li key={tab.key}>
              <Link
                href={statusHref(params, tab.key)}
                aria-current={isActive ? "true" : undefined}
                className={tabClass(isActive, tab.count === 0)}
              >
                {tab.label}
                <span className={tabCountClass(isActive)}>{tab.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function statusHref(params: Record<string, unknown>, status: StatusView | null): string {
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

/** Same filters, page 1, ordered by `sort` (null = newest first). */
function sortHref(params: Record<string, unknown>, sort: "deadline" | "-deadline" | "date" | "-date" | null): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "sort" || key === "page" || value === undefined) continue;
    if (key === "size" && value === ORDERS_PAGE_SIZE) continue;
    url.set(key, String(value));
  }
  if (sort) url.set("sort", sort);
  const search = url.toString();
  return search ? `/orders?${search}` : "/orders";
}

function modeHref(params: Record<string, unknown>, mode: "orders" | "items"): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "mode" || key === "page" || key === "itemStatus" || key === "pay" || key === "status" || value === undefined) continue;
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
    <nav aria-label="Item status" className={TAB_NAV}>
      <ul className={TAB_LIST}>
        <li>
          <Link
            href={itemStatusHref(params, null)}
            aria-current={selected === null ? "true" : undefined}
            className={tabClass(selected === null)}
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
                className={tabClass(isActive)}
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
    alert: task.alert,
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
