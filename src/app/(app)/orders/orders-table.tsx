"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Ban, Camera, CheckCircle2, ChevronDown, ExternalLink, Eye, Globe, ListTree, MessageSquareText, RotateCcw, Trash2, X, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { SiYoutube } from "react-icons/si";
import { toast } from "sonner";

import { FiverrIcon } from "@/components/brand/fiverr-icon";
import { CategoryThumb } from "@/components/catalog/category-thumb";
import { ItemUpdatesSheet } from "@/components/orders/item-updates";
import { UnreadBadge } from "@/components/orders/unread-badge";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { DeadlineCountdown, formatDeadlineDate, useNowMinute } from "@/components/ui/deadline";
import { CustomerContactLines } from "@/components/customers/customer-contact";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { ALERT_AUDIENCE_LABELS, ALERT_LEVEL_LABELS, worstFirst, type OrderAlertRow } from "@/lib/orders/alert-rules";
import { ALERT_TONE } from "@/lib/orders/alert-tone";
import type { OrderSourceInfo } from "@/lib/orders/source-info";
import { StatusBadge, StatusDot, type StatusTone } from "@/components/ui/status-dot";
import { changeOrderItemStatusAction, deleteOrderAction } from "@/lib/orders/actions";
import { canTransitionItem, ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import type { OrderItemStatus } from "@/generated/prisma/client";
import { daysAgoLabel } from "@/lib/time/pkt";
import { cn } from "@/lib/utils";
import { ColumnPicker, useColumnSettings, type ColumnDef } from "./column-picker";

/**
 * The orders list for the team (admins, employees; owner request 2026-11-15:
 * "update the Orders page for employee and admins as well", in the
 * progress-rings design the worker list uses). One compact row per order: a
 * progress ring, the order and customer, its services as logo + name, the
 * channel, status and amount, and the deadline; actions sit in a "⋯" menu.
 * The services line opens the order's items under the row (confirmed
 * 2026-10-05: "each row would be a dropdown ... who its assigned to and
 * progress"). All redaction already happened server-side
 * (src/lib/orders/visibility.ts's `redactOrderListItems`): `items` here is
 * only what this actor may see.
 */

/** `title` is the channel/video name read from YouTube, shown with the link (2026-11-11). */
export type ChannelLink = { href: string; label: string; title?: string | null };

export type OrdersTableItem = {
  id: string;
  orderId: string;
  channel: ChannelLink | null;
  /** The signed-in worker's own pending item: offer Accept. */
  canAccept: boolean;
  /** Unread update notifications for this item (2026-11-15). */
  unreadUpdates?: number;
  serviceName: string;
  /** Shown as category logo + service name (2026-11-15). */
  serviceTitle?: string;
  categoryName?: string;
  categoryImageUrl?: string | null;
  assigneeLabel: string;
  assigned?: boolean;
  statusLabel: string;
  statusTone: StatusTone;
  status: import("@/generated/prisma/client").OrderItemStatus;
  metricLabel: string | null;
  startingCount: number | null;
  currentCount: number | null;
  targetCount: number | null;
};

export type OrdersTableRow = {
  id: string;
  orderNumber: number;
  customerName: string | null;
  /** The Fiverr profile, or an External order's details (2026-11-15). Null for anyone but admins and employees. */
  source?: OrderSourceInfo | null;
  /** Open alerts, marked beside the name; empty for anyone outside the team (2026-12-31). */
  alerts?: ReadonlyArray<Pick<OrderAlertRow, "audience" | "level" | "body">>;
  status: import("@/generated/prisma/client").OrderStatus;
  statusLabel: string;
  statusTone: StatusTone;
  /** For a worker, their own (earliest item) deadline. */
  deadline: Date | null;
  /** Completed, delivered or cancelled: show the date, no countdown. */
  finished: boolean;
  /** Past its deadline and not finished. */
  isOverdue: boolean;
  itemCount: number;
  /** The order date; null for anyone who may not see order details. */
  orderDate?: Date | null;
  amountLabel: string | null;
  progressPercent: number | null;
  /** Distinct client channels across this row's visible items. */
  channels: ChannelLink[];
  /** Screenshot requests waiting for the team on this order (team view only, 2026-11-11). */
  openRequests: number;
  /** Items whose worker can't continue, waiting to be reassigned (team view only). */
  withdrawRequests: number;
  /** Unread update notifications across this row's items (2026-11-15). */
  unreadUpdates?: number;
  items: OrdersTableItem[];
};

const numberFormat = new Intl.NumberFormat("en-US");
type ColumnKey = "services" | "status" | "amount" | "orderDate" | "deadline";

/** The desktop columns that can be hidden and reordered; the order itself and the ⋯ menu stay put. */
const COLUMNS: (ColumnDef<ColumnKey> & { width: string })[] = [
  { key: "services", label: "Services", width: "minmax(0,1.4fr)" },
  { key: "status", label: "Status", width: "110px" },
  { key: "amount", label: "Amount", width: "90px" },
  { key: "orderDate", label: "Order date", width: "92px" },
  { key: "deadline", label: "Deadline", width: "140px" },
];
const ALL_KEYS = COLUMNS.map((column) => column.key);
const COLUMNS_KEY = "orders-list-columns-v1";
/** The template and each cell's column come from CSS variables set on the table. */
const GRID = "md:grid-cols-[var(--orders-grid)]";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export function OrdersTable({
  rows,
  showCustomer,
  showAmount,
  canPostUpdates = false,
  canDelete = false,
  deadlineSort,
  orderDateSort,
  cards = false,
}: {
  rows: OrdersTableRow[];
  showCustomer: boolean;
  showAmount: boolean;
  /** The team posts updates on any item from the list (owner request, 2026-11-15). */
  canPostUpdates?: boolean;
  canDelete?: boolean;
  /** Present for the team: the current deadline order and the link that cycles soonest → latest → newest first. */
  deadlineSort?: { direction: "deadline" | "-deadline" | null; href: string };
  /** The same for the order date: oldest → newest → the default order. */
  orderDateSort?: { direction: "date" | "-date" | null; href: string };
  /** Phones: each order as its own card, animated as it scrolls into view. */
  cards?: boolean;
}) {
  const available = COLUMNS.filter((column) =>
    column.key === "amount" ? showAmount : column.key === "orderDate" ? orderDateSort !== undefined || rows.some((row) => row.orderDate) : true,
  );
  const columns = useColumnSettings(COLUMNS_KEY, available, ALL_KEYS);
  const gridVars = {
    "--orders-grid": ["minmax(0,1.2fr)", ...columns.shown.map((key) => COLUMNS.find((column) => column.key === key)!.width), "28px"].join(" "),
    // Column 1 is the order (ring and name); the ⋯ menu comes last.
    ...Object.fromEntries(columns.shown.map((key, index) => [`--col-${key}`, String(index + 2)])),
    "--col-actions": String(columns.shown.length + 2),
  } as CSSProperties;
  const headers: Record<ColumnKey, ReactNode> = {
    services: <span key="services">Services</span>,
    status: <span key="status">Status</span>,
    amount: (
      <span key="amount" className="text-right">
        Amount
      </span>
    ),
    orderDate: (
      <SortHeader
        key="orderDate"
        label="Order date"
        direction={orderDateSort?.direction === "date" ? "ascending" : orderDateSort?.direction === "-date" ? "descending" : null}
        href={orderDateSort?.href}
        title={orderDateSort?.direction === "date" ? "Oldest first — click for newest first" : orderDateSort?.direction === "-date" ? "Newest first — click for the default order" : "Sort by order date"}
      />
    ),
    deadline: (
      <SortHeader
        key="deadline"
        className="text-right"
        label="Deadline"
        direction={deadlineSort?.direction === "deadline" ? "ascending" : deadlineSort?.direction === "-deadline" ? "descending" : null}
        href={deadlineSort?.href}
        title={deadlineSort?.direction === "deadline" ? "Soonest first — click for latest first" : deadlineSort?.direction === "-deadline" ? "Latest first — click for newest orders" : "Sort by deadline"}
      />
    ),
  };
  const [updatesId, setUpdatesId] = useState<string | null>(null);
  const router = useRouter();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Same server action and rules as Accept on the order page; one at a time, since each recalculates the order.
  const accept = (key: string, itemIds: string[]) => {
    setBusy(key);
    startTransition(async () => {
      let accepted = 0;
      let firstError: string | null = null;
      for (const itemId of itemIds) {
        const result = await changeOrderItemStatusAction({ itemId, status: "PROCESSING" });
        if (result.ok) accepted += 1;
        else firstError ??= result.error;
      }
      if (accepted > 0) toast.success(accepted === 1 ? "Task accepted." : `${accepted} tasks accepted.`);
      if (firstError) toast.error(firstError);
      setBusy(null);
      router.refresh();
    });
  };

  return (
    <>
      <div style={gridVars}>
      <div className={cn("hidden items-center gap-x-3 border-b border-zinc-200/80 bg-zinc-50/80 px-4 py-2 text-[11px] font-medium uppercase tracking-[0.06em] text-zinc-500 md:grid", GRID)}>
        <span>Order</span>
        {columns.shown.map((key) => headers[key])}
        <span className="relative -my-1 justify-self-center">
          <ColumnPicker columns={available} settings={columns} />
        </span>
      </div>
      <ul aria-label="Orders" className={cards ? "max-md:space-y-2.5 md:divide-y md:divide-zinc-100" : "divide-y divide-zinc-100"}>
        {rows.map((order) => (
          <OrderRow
            key={order.id}
            order={order}
            showCustomer={showCustomer}
            showAmount={showAmount}
            shown={columns.shown}
            card={cards}
            open={expanded.has(order.id)}
            onToggle={() => toggle(order.id)}
            busy={busy}
            onAccept={accept}
            canPostUpdates={canPostUpdates}
            canDelete={canDelete}
            onUpdates={setUpdatesId}
            onExpand={() => setExpanded((current) => new Set(current).add(order.id))}
          />
        ))}
      </ul>
      </div>
      {updatesId ? <ItemUpdatesSheet itemId={updatesId} onClose={() => setUpdatesId(null)} /> : null}
    </>
  );
}

/**
 * How long ago the order came in; hovering shows the date. It sits above the
 * row's link, so it is a link to the order itself and a click still opens it.
 */
function OrderAge({ orderId, date, className }: { orderId: string; date: Date | null; className: string }) {
  const now = useNowMinute();
  if (!date) return <span className={className}>—</span>;
  return (
    <Link href={`/orders/${orderId}`} tabIndex={-1} title={dateFormat.format(date)} className={cn("relative", className)}>
      {/* The server doesn't know "now": the text appears once the page is live. */}
      <time dateTime={date.toISOString()}>{now === null ? "" : daysAgoLabel(date, now)}</time>
    </Link>
  );
}

/** A column title; sortable ones are links that cycle the order. */
function SortHeader({ label, direction, href, title, className }: { label: string; direction: "ascending" | "descending" | null; href?: string; title: string; className?: string }) {
  if (!href) return <span className={className}>{label}</span>;
  return (
    <span className={className} aria-sort={direction ?? "none"}>
      <Link href={href} title={title} className={cn("inline-flex items-center gap-1 whitespace-nowrap uppercase hover:text-zinc-900", direction && "text-indigo-700")}>
        {label}
        {direction === "ascending" ? <ArrowUp aria-hidden="true" className="size-3" /> : direction === "descending" ? <ArrowDown aria-hidden="true" className="size-3" /> : <ArrowUpDown aria-hidden="true" className="size-3 text-zinc-400" />}
      </Link>
    </span>
  );
}

function OrderRow({
  order,
  showCustomer,
  showAmount,
  shown,
  card,
  open,
  onToggle,
  busy,
  onAccept,
  canPostUpdates,
  canDelete,
  onUpdates,
  onExpand,
}: {
  order: OrdersTableRow;
  showCustomer: boolean;
  showAmount: boolean;
  /** The desktop columns in view; phones always show the whole card. */
  shown: readonly ColumnKey[];
  card: boolean;
  open: boolean;
  onToggle: () => void;
  busy: string | null;
  onAccept: (key: string, itemIds: string[]) => void;
  canPostUpdates: boolean;
  canDelete: boolean;
  onUpdates: (itemId: string) => void;
  onExpand: () => void;
}) {
  const router = useRouter();
  const price = showAmount ? order.amountLabel : null;
  const hidden = (key: ColumnKey) => !shown.includes(key) && "md:hidden";
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, startDelete] = useTransition();
  const unreadItems = order.items.filter((item) => (item.unreadUpdates ?? 0) > 0);
  // One item with news opens its updates; several open the items so each shows its own badge.
  const openUnread = () => (unreadItems.length === 1 ? onUpdates(unreadItems[0]!.id) : onExpand());
  const acceptable = order.items.filter((item) => item.canAccept);
  const first = order.items[0];
  const channel = order.channels[0];
  const accepting = busy === order.id;
  const hasMeta = (order.unreadUpdates ?? 0) > 0 || order.withdrawRequests > 0 || order.openRequests > 0;

  const handleDelete = () => {
    startDelete(async () => {
      const result = await deleteOrderAction({ orderId: order.id });
      if (result.ok) {
        toast.success("Order deleted.");
        router.refresh();
      } else {
        toast.error(result.error);
      }
      setDeleteConfirm(false);
    });
  };

  const menu: ActionMenuItem[] = [
    ...(acceptable.length > 0
      ? [
          {
            label: accepting ? "Accepting…" : acceptable.length > 1 ? `Accept ${acceptable.length} tasks` : "Accept task",
            icon: CheckCircle2,
            tone: "primary" as const,
            disabled: accepting,
            onSelect: () => onAccept(order.id, acceptable.map((item) => item.id)),
          },
          "separator" as const,
        ]
      : []),
    ...(canPostUpdates && order.items.length === 1
      ? [{ label: "Post update", icon: MessageSquareText, onSelect: () => onUpdates(order.items[0]!.id) }]
      : []),
    { label: "Open order", icon: Eye, href: `/orders/${order.id}` },
    ...(order.items.length > 0 ? [{ label: open ? "Hide items" : `Show items (${order.items.length})`, icon: ListTree, onSelect: onToggle }] : []),
    ...(channel ? [{ label: isYoutube(channel.href) ? "Open on YouTube" : "Open link", icon: ExternalLink, href: channel.href, external: true }] : []),
    ...(canDelete ? ["separator" as const, { label: "Delete order", icon: Trash2, tone: "danger" as const, onSelect: () => setDeleteConfirm(true) }] : []),
  ];

  return (
    <li
      className={cn(
        "relative transition-colors hover:bg-zinc-50/70",
        open && "bg-zinc-50/70",
        // Raised while in use, so its tooltip stays above the next card.
        card && "order-card max-md:rounded-[14px] max-md:border max-md:border-zinc-200/80 max-md:bg-white max-md:shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.12)] max-md:focus-within:z-10 max-md:hover:z-10",
      )}
    >
      {deleteConfirm ? (
        <Modal open onClose={() => setDeleteConfirm(false)} labelledBy={`delete-order-${order.id}`} className={cn(SHEET_CLASS, "sm:max-w-sm")}>
          <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
            <div>
              <p className="text-xs font-medium tabular-nums text-zinc-500">Order #{order.orderNumber}</p>
              <h2 id={`delete-order-${order.id}`} className="text-[15px] font-semibold text-zinc-900">Delete order?</h2>
            </div>
            <button type="button" onClick={() => setDeleteConfirm(false)} aria-label="Close" className="rounded-[8px] p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <p className="px-5 py-4 text-[13px] text-zinc-600">This will permanently delete order #{order.orderNumber} and all its items. This cannot be undone.</p>
          <div className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
            <button type="button" onClick={() => setDeleteConfirm(false)} className="rounded-[8px] px-3.5 py-1.5 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100">Cancel</button>
            <button type="button" onClick={handleDelete} disabled={deleting} className="rounded-[8px] bg-red-600 px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-red-700 disabled:opacity-50">
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </Modal>
      ) : null}
      <Link href={`/orders/${order.id}`} className="absolute inset-0" aria-label={`Open order #${order.orderNumber}`} />

      {/* One grid for every width, each cell placed for phones (name and status, with time left and age on the right; then services, channel and badges, price at the bottom)
          and for desktop (order, services, status, amount, deadline, menu; two text lines per row). */}
      <div className={cn("grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 md:gap-y-0.5 md:py-2.5", GRID)}>
        {/* The ring circles the source icon, in front of the customer's name in the same column (owner request,
            2026-12-25); the percentage is in the icon's tooltip. With no icon to show, the number stays in the ring. */}
        <Ring percent={order.progressPercent} className={cn("col-start-1 row-span-2 row-start-1 size-9 self-center justify-self-start", order.source && "[&_text]:hidden")} />
        {order.source ? (
          <SourceIcon
            source={order.source}
            orderNumber={order.orderNumber}
            progressPercent={order.progressPercent}
            className="col-start-1 row-span-2 row-start-1 ml-2 h-9 self-center justify-self-start"
          />
        ) : null}

        {/* The padding is the ring's room. */}
        <div className={cn("col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 self-end pl-[46px] md:self-center", !hasMeta && "md:row-span-2 md:row-start-1")}>
          {/* The customer leads the row (owner request, 2026-12-24); the number is only the fallback when there is no name to show. */}
          {showCustomer && order.customerName ? (
            <span className="truncate text-[14px] font-semibold text-zinc-900">{order.customerName}</span>
          ) : (
            <span className="text-[14px] font-semibold tabular-nums text-zinc-900">Order #{order.orderNumber}</span>
          )}
          <AlertMark order={order} />
        </div>

        {first ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} the items of order #${order.orderNumber}`}
            className={cn(!channel && price ? "col-span-1" : "col-span-3", "relative col-start-1 row-start-3 inline-flex min-w-0 max-w-full items-center gap-1.5 justify-self-start rounded-[6px] text-[13px] font-medium text-zinc-800 hover:text-indigo-700 max-md:mt-2 md:col-span-1 md:col-start-[var(--col-services)] md:row-start-1", hidden("services"))}
          >
            <ServiceLogo item={first} />
            <span className="truncate">{first.serviceTitle ?? first.serviceName}</span>
            {order.items.length > 1 ? <span className="shrink-0 text-xs font-normal text-zinc-500">+{order.items.length - 1} more</span> : null}
            <ChevronDown aria-hidden="true" className={cn("size-3.5 shrink-0 text-zinc-400 transition-transform", open && "rotate-180")} />
          </button>
        ) : null}

        <StatusBadge
          tone={order.statusTone}
          label={order.statusLabel}
          className={cn("col-start-1 row-start-2 ml-[46px] self-start justify-self-start px-2 py-0.5 md:col-start-[var(--col-status)] md:row-span-2 md:row-start-1 md:ml-0 md:self-center", hidden("status"))}
        />
        {/* Phones: the price closes the card, on the last line it shares (owner request, 2026-12-25). */}
        {price ? (
          <span
            className={cn(
              "col-span-2 col-start-2 self-end justify-self-end whitespace-nowrap text-[15px] font-semibold tracking-tight tabular-nums text-zinc-900 md:col-span-1 md:col-start-[var(--col-amount)] md:row-span-2 md:row-start-1 md:self-center md:text-[13px] md:tracking-normal",
              channel ? "row-start-4" : "row-start-3",
              hidden("amount"),
            )}
          >
            {price}
          </span>
        ) : null}
        {hasMeta ? (
          <div className="col-span-3 col-start-1 row-start-5 mt-1 flex min-w-0 flex-wrap items-center gap-1.5 md:col-span-1 md:col-start-1 md:row-start-2 md:mt-0 md:pl-[46px]">
            <UnreadBadge count={order.unreadUpdates ?? 0} onClick={openUnread} />
            <Flags order={order} />
          </div>
        ) : null}

        {channel ? (
          <div className={cn(price ? "col-span-1" : "col-span-3", "col-start-1 row-start-4 flex min-w-0 items-center gap-1.5 text-xs md:col-span-1 md:col-start-[var(--col-services)] md:row-start-2", hidden("services"))}>
            <ChannelAnchor channel={channel} />
            {order.channels.length > 1 ? (
              <span className="shrink-0 rounded-full bg-zinc-100 px-1.5 py-px text-[11px] font-medium text-zinc-600" title={order.channels.slice(1).map((c) => c.label).join("\n")}>
                +{order.channels.length - 1}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Phones show the age whatever the desktop columns are. */}
        {order.orderDate || shown.includes("orderDate") ? (
          <OrderAge
            orderId={order.id}
            date={order.orderDate ?? null}
            className={cn("col-start-2 row-start-2 self-start justify-self-end whitespace-nowrap text-xs tabular-nums text-zinc-500 md:col-start-[var(--col-orderDate)] md:row-span-2 md:row-start-1 md:self-center md:justify-self-start md:text-[13px] md:text-zinc-700", hidden("orderDate"))}
          />
        ) : null}

        <div className={cn("col-start-2 row-start-1 self-end justify-self-end text-right md:col-start-[var(--col-deadline)] md:row-span-2 md:row-start-1 md:self-center", hidden("deadline"))}>
          {order.deadline ? (
            <DeadlineCountdown deadline={order.deadline} finished={order.finished} showDate={false} hideMinutes />
          ) : (
            <span className="text-xs text-zinc-400">No deadline</span>
          )}
        </div>
        <ActionMenu label={`Actions for order #${order.orderNumber}`} items={menu} className="relative col-start-3 row-span-2 row-start-1 -mr-1.5 self-center md:col-start-[var(--col-actions)] md:mr-0" />
      </div>

      {open ? (
        <ul aria-label={`Items of order #${order.orderNumber}`} className="relative mx-4 mb-3 divide-y divide-zinc-100 rounded-[10px] border border-zinc-200/80 bg-white md:mb-2.5 md:ml-[62px] md:mr-4">
          {order.items.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-zinc-500">No items visible.</li>
          ) : (
            order.items.map((item) => (
              <ItemLine
                key={item.id}
                item={item}
                orderId={order.id}
                busy={busy === item.id}
                onAccept={() => onAccept(item.id, [item.id])}
                onUpdates={canPostUpdates || (item.unreadUpdates ?? 0) > 0 ? () => onUpdates(item.id) : undefined}
              />
            ))
          )}
        </ul>
      ) : null}
    </li>
  );
}

/** A mark for an order with an open alert, in its worst level: the text on hover, the order on click. Above the row's own link. */
function AlertMark({ order }: { order: OrdersTableRow }) {
  const alerts = worstFirst(order.alerts ?? []);
  const worst = alerts[0];
  if (!worst) return null;
  const text = alerts.map((alert) => `${ALERT_LEVEL_LABELS[alert.level]}, ${ALERT_AUDIENCE_LABELS[alert.audience].toLowerCase()}: ${alert.body}`).join("\n");
  const { icon: Icon, mark } = ALERT_TONE[worst.level];
  return (
    <Link href={`/orders/${order.id}`} title={text} aria-label={`Order #${order.orderNumber} needs attention. ${text}`} className="relative shrink-0 rounded-[4px]">
      <Icon aria-hidden="true" className={cn("size-4", mark)} />
    </Link>
  );
}

/** One item under an opened order: ring, logo + service, who has it, delivered, status. */
function ItemLine({ item, orderId, busy, onAccept, onUpdates }: { item: OrdersTableItem; orderId: string; busy: boolean; onAccept: () => void; onUpdates?: () => void }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [confirmDone, setConfirmDone] = useState(false);
  const progress = itemProgress(item);

  const changeStatus = (status: OrderItemStatus, forceComplete?: boolean) => {
    startTransition(async () => {
      const result = await changeOrderItemStatusAction({ itemId: item.id, status, forceComplete });
      if (result.ok) router.refresh();
      else toast.error(result.error);
    });
  };

  const ITEM_STATUSES = Object.keys(ORDER_ITEM_STATUS_LABELS) as OrderItemStatus[];
  const nextStatuses = ITEM_STATUSES.filter((s) => canTransitionItem(item.status, s, { asAssignedWorkerOnly: false }));
  const orderedNext = [...nextStatuses.filter((s) => s !== "CANCELLED"), ...nextStatuses.filter((s) => s === "CANCELLED")];

  const menu: ActionMenuItem[] = [
    ...(item.canAccept ? [{ label: busy ? "Accepting…" : "Accept task", icon: CheckCircle2, tone: "primary" as const, disabled: busy, onSelect: onAccept }] : []),
    ...(onUpdates ? [{ label: "Post update", icon: MessageSquareText, onSelect: onUpdates }] : []),
    { label: "View order", icon: Eye, href: `/orders/${orderId}` },
    ...(item.channel ? [{ label: isYoutube(item.channel.href) ? "Open on YouTube" : "Open link", icon: ExternalLink, href: item.channel.href, external: true }] : []),
    ...(orderedNext.length > 0 ? ["separator" as const] : []),
    ...orderedNext.map((s) => ({
      label: s === "PROCESSING" ? "Accept" : s === "DONE" ? "Mark done" : s === "REFILL" ? "Send to refill" : ORDER_ITEM_STATUS_LABELS[s],
      icon: s === "CANCELLED" ? XCircle : s === "REFILL" ? RotateCcw : CheckCircle2,
      tone: s === "CANCELLED" ? "danger" as const : "default" as const,
      onSelect: s === "DONE" && progress && progress.percent < 100 ? () => setConfirmDone(true) : () => changeStatus(s),
    })),
  ];
  const assigned = item.assigned ?? item.assigneeLabel !== "Unassigned";
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 text-[13px] md:py-2">
      <Ring percent={progress?.percent ?? null} size={28} />
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 font-medium text-zinc-900">
          <ServiceLogo item={item} size={16} />
          <span className="truncate">{item.serviceTitle ?? item.serviceName}</span>
          {onUpdates ? <UnreadBadge count={item.unreadUpdates ?? 0} onClick={onUpdates} /> : null}
        </p>
        <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-4 items-center justify-center rounded-full text-[9px] font-semibold",
                assigned ? "bg-indigo-600 text-white" : "border border-dashed border-zinc-300 text-zinc-400",
              )}
            >
              {assigned ? initials(item.assigneeLabel) : ""}
            </span>
            <span className={assigned ? "text-zinc-700" : undefined}>{item.assigneeLabel}</span>
          </span>
          {progress ? (
            <span className="tabular-nums">
              <span className="font-medium text-zinc-700">{numberFormat.format(progress.delivered)}</span> of {numberFormat.format(progress.required)} {item.metricLabel}
              {item.currentCount !== null ? <span className="text-zinc-400"> · now {numberFormat.format(item.currentCount)}</span> : null}
            </span>
          ) : null}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <StatusDot tone={item.statusTone} label={item.statusLabel} />
        {menu.length > 0 ? <ActionMenu label={`Actions for ${item.serviceTitle ?? item.serviceName}`} items={menu} buttonClassName="size-7" /> : null}
      </div>
      {confirmDone && (
        <Modal open onClose={() => setConfirmDone(false)} labelledBy={`confirm-done-${item.id}`} className="m-auto w-full max-w-sm rounded-[14px] border border-zinc-200/80 bg-white shadow-[0_24px_64px_-16px_rgba(16,24,40,0.35)] backdrop:bg-zinc-950/30 backdrop:backdrop-blur-[2px]">
          <div className="px-5 py-4 border-b border-zinc-100">
            <h2 id={`confirm-done-${item.id}`} className="text-sm font-semibold text-zinc-900">Progress is incomplete</h2>
            <p className="mt-1 text-sm text-zinc-500">
              This item is at{" "}
              <span className="font-medium text-zinc-700">{progress?.percent ?? 0}%</span>
              . Marking it done will record the full target as delivered and close the item.
            </p>
          </div>
          <div className="flex justify-end gap-2 px-5 py-4">
            <button className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100" onClick={() => setConfirmDone(false)}>Cancel</button>
            <button className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700" onClick={() => { changeStatus("DONE", true); setConfirmDone(false); }}>Mark done</button>
          </div>
        </Modal>
      )}
    </li>
  );
}

/**
 * Where the order came from (owner request, 2026-11-15), as a small icon in front of the customer's name
 * (2026-12-24): the Fiverr logo or a globe for External orders. The details show on hover or keyboard focus, never
 * inline; an External order's icon also opens its full details (with contact links) on click. `source` is null for
 * anyone who may not see it (workers, outsourced workers), so nothing renders for them.
 */
export function SourceIcon({ source, orderNumber, progressPercent = null, className }: { source: OrderSourceInfo; orderNumber: number; progressPercent?: number | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const external = source.kind === "EXTERNAL";
  return (
    <>
      {/* z-10 keeps the icon above the row link; the open one rises above the icons of the rows below it. */}
      <span className={cn("group/src relative z-10 inline-flex shrink-0 items-center hover:z-50 focus-within:z-50", className)}>
        {source.kind === "FIVERR" ? (
          <span tabIndex={0} role="img" aria-label={source.profileName ? `Fiverr, ${source.profileName}` : "Fiverr"} className="grid size-5 cursor-default place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40">
            <FiverrIcon className="size-[18px]" />
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="External order details"
            className="grid size-5 place-items-center rounded-[5px] text-sky-600 outline-none hover:bg-sky-50 focus-visible:ring-2 focus-visible:ring-sky-500/40"
          >
            <Globe aria-hidden="true" className="size-3.5" />
          </button>
        )}
        <span
          role="tooltip"
          className="pointer-events-none invisible absolute left-0 top-full z-30 mt-1.5 w-64 rounded-[10px] border border-zinc-200 bg-white p-3 text-left text-xs font-normal leading-snug text-zinc-700 opacity-0 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.25)] transition-opacity group-hover/src:visible group-hover/src:opacity-100 group-focus-within/src:visible group-focus-within/src:opacity-100"
        >
          {source.kind === "FIVERR" ? (
            <>
              <span className="block text-[13px] font-semibold text-zinc-900">Fiverr order</span>
              <TipRow label="Profile">{source.profileName ?? "—"}</TipRow>
              <TipRow label="Order ref">{source.reference ?? "—"}</TipRow>
              {progressPercent !== null ? <TipRow label="Progress">{progressPercent}%</TipRow> : null}
            </>
          ) : (
            <>
              <span className="block text-[13px] font-semibold text-zinc-900">External order</span>
              <TipRow label="Reference">{source.reference ?? "—"}</TipRow>
              <TipRow label="Order date">{source.orderDate ? formatDeadlineDate(source.orderDate) : "—"}</TipRow>
              {progressPercent !== null ? <TipRow label="Progress">{progressPercent}%</TipRow> : null}
              {source.customer ? (
                <TipRow label="Customer">
                  {[source.customer.name, source.customer.email, source.customer.phone, source.customer.whatsappNumber ? `WhatsApp ${source.customer.whatsappNumber}` : null]
                    .filter(Boolean)
                    .map((line) => (
                      <span key={line} className="block break-words">
                        {line}
                      </span>
                    ))}
                </TipRow>
              ) : null}
              {source.notes ? <TipRow label="Notes"><span className="line-clamp-3 whitespace-pre-wrap">{source.notes}</span></TipRow> : null}
              <span className="mt-2 block text-[11px] text-zinc-400">Click the icon for the full details.</span>
            </>
          )}
        </span>
      </span>
      {external && source.kind === "EXTERNAL" && open ? (
        <Modal open onClose={() => setOpen(false)} labelledBy={`source-title-${orderNumber}`} className={cn(SHEET_CLASS, "sm:max-w-md")}>
          <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
            <div>
              <p className="text-xs font-medium tabular-nums text-zinc-500">Order #{orderNumber}</p>
              <h2 id={`source-title-${orderNumber}`} className="text-[15px] font-semibold text-zinc-900">
                External order
              </h2>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-[8px] p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <dl className="divide-y divide-zinc-100 px-5 text-[13px]">
            <SourceRow label="Reference">{source.reference ?? <span className="text-zinc-400">None</span>}</SourceRow>
            <SourceRow label="Customer">
              {source.customer ? (
                <span className="block">
                  <span className="block font-medium text-zinc-900">{source.customer.name}</span>
                  <CustomerContactLines customer={source.customer} className="mt-1 flex flex-col items-end" />
                </span>
              ) : (
                <span className="text-zinc-400">Not set</span>
              )}
            </SourceRow>
            <SourceRow label="Order date">{source.orderDate ? formatDeadlineDate(source.orderDate) : <span className="text-zinc-400">—</span>}</SourceRow>
            {source.notes ? (
              <SourceRow label="Notes">
                <span className="whitespace-pre-wrap text-zinc-700">{source.notes}</span>
              </SourceRow>
            ) : null}
          </dl>
          <div className="px-5 pb-4" />
        </Modal>
      ) : null}
    </>
  );
}

function TipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="mt-1.5 grid grid-cols-[68px_minmax(0,1fr)] gap-2">
      <span className="text-zinc-400">{label}</span>
      <span className="min-w-0 text-zinc-800">{children}</span>
    </span>
  );
}

function SourceRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0 text-zinc-800">{children}</dd>
    </div>
  );
}

/** Delivered since the start, out of what was asked for, as the ring measures it. */
function itemProgress(item: OrdersTableItem): { delivered: number; required: number; percent: number } | null {
  if (!item.metricLabel || item.targetCount === null) return null;
  const start = Math.max(0, item.startingCount ?? 0);
  const delivered = Math.max(0, (item.currentCount ?? start) - start);
  const required = Math.max(0, item.targetCount - start);
  return { delivered, required, percent: required > 0 ? Math.min(100, Math.round((delivered / required) * 100)) : 0 };
}

function ServiceLogo({ item, size = 18 }: { item: OrdersTableItem; size?: number }) {
  if (!item.categoryName) return null;
  return <CategoryThumb name={item.categoryName} imageUrl={item.categoryImageUrl ?? null} size={size} className="rounded-[5px]" />;
}

/** Progress as a ring with the percentage inside. */
function Ring({ percent, size = 44, className }: { percent: number | null; size?: number; className?: string }) {
  const stroke = size <= 28 ? 3 : 4;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const value = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={percent === null ? "No progress to show" : `${value}% done`} className={cn("shrink-0", className)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-zinc-200/80" />
      {percent !== null && value > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c.toFixed(2)}
          strokeDashoffset={(c * (1 - value / 100)).toFixed(2)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={value >= 100 ? "stroke-emerald-500" : "stroke-indigo-600"}
        />
      ) : null}
      {size > 28 ? (
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className={cn("fill-zinc-800 font-semibold tabular-nums", size < 40 ? "text-[9px]" : "text-[11px]")}>
          {percent === null ? "—" : `${value}%`}
        </text>
      ) : null}
    </svg>
  );
}

function Flags({ order }: { order: OrdersTableRow }) {
  if (order.withdrawRequests === 0 && order.openRequests === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {order.withdrawRequests > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-inset ring-red-200">
          <Ban aria-hidden="true" className="size-3" />
          Can&apos;t continue
        </span>
      ) : null}
      {order.openRequests > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          <Camera aria-hidden="true" className="size-3" />
          {order.openRequests === 1 ? "Screenshots requested" : `${order.openRequests} screenshot requests`}
        </span>
      ) : null}
    </div>
  );
}

/** Opens the client's channel in a new tab; never fetched by the server. */
function ChannelAnchor({ channel }: { channel: ChannelLink }) {
  return (
    <a
      href={channel.href}
      target="_blank"
      rel="noreferrer noopener"
      title={channel.href}
      className="relative inline-flex min-w-0 max-w-full items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
    >
      {isYoutube(channel.href) ? <SiYoutube aria-hidden="true" className="size-3.5 shrink-0 text-[#FF0000]" /> : null}
      <span className="truncate">{channel.title ?? channel.label}</span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function isYoutube(href: string): boolean {
  return /youtube\.com|youtu\.be/i.test(href);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}
