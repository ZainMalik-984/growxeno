"use client";

import { useTransition, type ReactNode } from "react";
import { AtSign, BarChart3, CalendarClock, CheckCircle2, Eye, Link2, RefreshCw, UserRound, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/status-dot";
import { Card, PHONE_FLUSH } from "@/components/ui/card";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import { ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import { safeExternalHref } from "@/lib/orders/safe-href";
import { itemLinkParts, type ItemLinkParts } from "@/lib/youtube/link-parts";
import { daysAgoLabel, daysLeftLabel } from "@/lib/time/pkt";
import { useNowMinute } from "@/components/ui/deadline";
import { cn } from "@/lib/utils";
import type { FlatOrderItemRow, OrderItemRow } from "@/lib/orders/queries";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { UnreadBadge } from "@/components/orders/unread-badge";
import { keepWithWorkerAction } from "@/lib/order-updates/actions";
import { refreshOrderItemStatsAction } from "@/lib/youtube/actions";
import { AcceptanceBadge, useItemActions, type ItemActionsOptions } from "./[id]/order-items-panel";
import { ColumnPicker, useColumnSettings } from "./column-picker";

function fmt(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
}

function num(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString();
}

type ColKey = "service" | "channel" | "status" | "assignee" | "assignedDays" | "start" | "current" | "completed" | "need" | "remaining" | "stop" | "deadline";

const ALL_COLS: { key: ColKey; label: string }[] = [
  { key: "service",  label: "Service"  },
  { key: "channel",  label: "Channel"  },
  { key: "status",   label: "Status"   },
  { key: "assignee", label: "Assignee" },
  { key: "assignedDays", label: "Assigned" },
  { key: "start",    label: "Start"    },
  { key: "current",   label: "Current"   },
  { key: "completed", label: "Completed" },
  { key: "need",      label: "Need"      },
  { key: "remaining", label: "Remaining" },
  { key: "stop",     label: "Stop"     },
  { key: "deadline", label: "Deadline" },
];

const DEFAULT_VISIBLE: ColKey[] = ["service", "channel", "status", "assignee", "assignedDays", "current", "need", "remaining", "stop", "deadline"];
const LS_KEY = "orders-items-columns-v2";

/** The ways to open a YouTube link; empty when there is only the link itself. */
function linkMenu(parts: ItemLinkParts | null): ActionMenuItem[] {
  if (!parts || (!parts.idHref && !parts.studioHref)) return [];
  const item = (label: string, icon: LucideIcon, href: string) => ({ label, icon, href, external: true });
  return [
    item(parts.label, parts.label.startsWith("@") ? AtSign : Link2, parts.href),
    ...(parts.idHref ? [item(parts.idHref.includes("/channel/") ? "Channel ID link" : "Video link", Link2, parts.idHref)] : []),
    ...(parts.studioHref ? [item("Studio analytics", BarChart3, parts.studioHref)] : []),
  ];
}

/** Still to deliver: nothing once done; unknown without a target and a count, or once cancelled. */
function remainingOf(row: FlatOrderItemRow): number | null {
  if (row.status === "CANCELLED" || row.targetCount == null) return null;
  if (row.status === "DONE") return 0;
  const count = row.currentCount ?? row.startingCount;
  return count == null ? null : Math.max(0, row.targetCount - count);
}

/** Without the item details nothing can be done from a row but open its order. */
const NO_ACTIONS: ItemActionsOptions = {
  services: [],
  outsourcedWorkers: [],
  currentUserId: "",
  currentOutsourcedWorkerId: null,
  canCreate: false,
  canEdit: false,
  canAssign: false,
  canChangeStatus: false,
  canViewAll: false,
  showCosts: false,
};

export function OrderItemsTable({
  rows,
  details = {},
  actions = NO_ACTIONS,
  unreadByItem = {},
  footer,
}: {
  rows: FlatOrderItemRow[];
  /** Each row's full item, by id: what its status shows and its menu can do. */
  details?: Record<string, OrderItemRow>;
  actions?: ItemActionsOptions;
  unreadByItem?: Record<string, number>;
  footer?: ReactNode;
}) {
  const columns = useColumnSettings(LS_KEY, ALL_COLS, DEFAULT_VISIBLE);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { forItem, dialogs, openUpdates, openReassign, openDeadline } = useItemActions(actions);

  const run = (action: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
      router.refresh();
    });
  };

  /** Everything the order page offers for the item: its buttons first, then its menu, plus what that page keeps inline. */
  const menuFor = (row: FlatOrderItemRow): ActionMenuItem[] => {
    const view: ActionMenuItem = { label: "View order", icon: Eye, href: `/orders/${row.orderId}` };
    const item = details[row.id];
    if (!item) return [view];
    const { nextSteps, menu } = forItem(item);

    const inline: ActionMenuItem[] = [];
    if (row.linkStats) inline.push({ label: "Refresh from YouTube", icon: RefreshCw, onSelect: () => run(() => refreshOrderItemStatsAction({ itemId: item.id })) });
    if (actions.canEdit && item.deadline) inline.push({ label: "Edit deadline", icon: CalendarClock, onSelect: () => openDeadline(item) });
    const withdraw = item.withdrawRequest;
    if (withdraw && actions.canViewAll && actions.canAssign && actions.canCreate) {
      inline.push({ label: "Reassign what's left", icon: UserRound, onSelect: () => openReassign(item) });
      inline.push({ label: `Keep with ${withdraw.authorLabel}`, icon: CheckCircle2, onSelect: () => run(() => keepWithWorkerAction({ requestId: withdraw.id, note: "" })) });
    }
    // The inline ones go above the menu's last group (Remove).
    const cut = menu.indexOf("separator");
    const at = cut === -1 ? menu.length : cut;

    return [
      view,
      "separator",
      ...nextSteps.map((step): ActionMenuItem => ({ ...step, tone: "primary" })),
      ...menu.slice(0, at),
      ...inline,
      ...menu.slice(at),
    ];
  };
  const cols = columns.shown.map((key) => ALL_COLS.find((c) => c.key === key)!);
  // Null on the server: the day counts appear once the page is live.
  const now = useNowMinute();

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <Card className="border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)]">
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-900">No items found</p>
            <p className="mt-1 text-[13px] text-zinc-500">Try changing the filters.</p>
          </div>
        </Card>
      ) : (
        <Card className={cn("border-zinc-200/80 overflow-hidden p-0 sm:p-0 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)]", PHONE_FLUSH)}>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] [&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
              <thead>
                <tr className="border-b border-zinc-100">
                  {cols.map((c) => (
                    <th key={c.key} className="px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      {c.label}
                    </th>
                  ))}
                  {/* The column above the ⋯ menus holds the column button. */}
                  <th className="sticky right-0 z-10 bg-white py-2 pl-2 pr-3 text-right">
                    <span className="inline-flex align-middle">
                      <ColumnPicker columns={ALL_COLS} settings={columns} />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((row) => {
                  const href = row.channelLink ? safeExternalHref(row.channelLink) : null;
                  const parts = itemLinkParts(row.channelLink, row.linkStats);
                  const links = linkMenu(parts);
                  // A YouTube link reads as its @handle (or title); other platforms keep the address.
                  const linkText = row.linkStats ? parts?.label : row.channelLink?.replace(/^https?:\/\/(www\.)?/, "");
                  const need = row.targetCount != null && row.startingCount != null ? row.targetCount - row.startingCount : null;
                  const progress =
                    row.startingCount != null && row.targetCount != null && row.currentCount != null && row.targetCount > row.startingCount
                      ? Math.min(100, Math.round(((row.currentCount - row.startingCount) / (row.targetCount - row.startingCount)) * 100))
                      : null;

                  return (
                    <tr key={row.id} className="group hover:bg-zinc-50/60">
                      {cols.map((c) => {
                        switch (c.key) {
                          case "service":
                            return (
                              <td key={c.key} className="px-3 py-3">
                                <div className="flex items-center gap-2">
                                  {row.categoryImageUrl ? (
                                    <img src={row.categoryImageUrl} alt="" className="size-5 shrink-0 rounded-full object-cover" />
                                  ) : (
                                    <span className="size-5 shrink-0 rounded-full bg-zinc-100" />
                                  )}
                                  <span className="text-zinc-700">{row.serviceTitle}</span>
                                </div>
                              </td>
                            );
                          case "channel":
                            return (
                              <td key={c.key} className="px-3 py-3">
                                {href ? (
                                  <div className="flex items-center gap-1">
                                    <a href={href} target="_blank" rel="noopener noreferrer" title={row.channelLink ?? undefined} className="block max-w-56 truncate text-indigo-600 hover:underline">
                                      {linkText}
                                    </a>
                                    {links.length > 0 && <ActionMenu label={`Links for item #${row.orderNumber}`} items={links} icon={Link2} className="shrink-0" buttonClassName="size-6" />}
                                  </div>
                                ) : (
                                  <span className="text-zinc-400">—</span>
                                )}
                              </td>
                            );
                          case "status": {
                            const item = details[row.id];
                            return (
                              <td key={c.key} className="px-3 py-3">
                                <div className="flex flex-col items-start gap-1">
                                  <span className="flex items-center gap-1.5">
                                    <StatusBadge tone={ITEM_STATUS_TONE[row.status]} label={ORDER_ITEM_STATUS_LABELS[row.status]} className="px-2 py-0.5" />
                                    <UnreadBadge count={unreadByItem[row.id] ?? 0} onClick={() => openUpdates(row.id)} />
                                  </span>
                                  {item && <AcceptanceBadge item={item} />}
                                  {item?.withdrawRequest && (
                                    <button type="button" onClick={() => openUpdates(row.id)} className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800 ring-1 ring-inset ring-red-200 hover:bg-red-100">
                                      Can&apos;t continue
                                    </button>
                                  )}
                                  {item?.hasOpenRequest && (
                                    <button type="button" onClick={() => openUpdates(row.id)} className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200 hover:bg-amber-100">
                                      Screenshots requested
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          }
                          case "assignee":
                            return (
                              <td key={c.key} className="px-3 py-3 text-zinc-700">
                                {row.outsourcedWorker?.name ?? row.workerName ?? <span className="text-zinc-400">—</span>}
                                {row.workerPaid && (
                                  <span className="ml-1.5 inline-block rounded-full bg-emerald-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">Paid</span>
                                )}
                              </td>
                            );
                          case "start":
                            return <td key={c.key} className="px-3 py-3 tabular-nums text-zinc-700">{num(row.startingCount)}</td>;
                          case "current":
                            return (
                              <td key={c.key} className="px-3 py-3 tabular-nums text-zinc-700">
                                <div className="flex flex-col gap-1">
                                  <span>{num(row.currentCount)}</span>
                                  {progress !== null && <ProgressBar percent={progress} className="w-16" />}
                                </div>
                              </td>
                            );
                          case "completed": {
                            const completed =
                              row.currentCount != null && row.startingCount != null
                                ? Math.max(0, row.currentCount - row.startingCount)
                                : null;
                            return <td key={c.key} className="px-3 py-3 tabular-nums text-zinc-700">{num(completed)}</td>;
                          }
                          case "need":
                            return <td key={c.key} className="px-3 py-3 tabular-nums text-zinc-700">{num(need)}</td>;
                          case "stop":
                            return <td key={c.key} className="px-3 py-3 tabular-nums text-zinc-700">{num(row.targetCount)}</td>;
                          case "assignedDays":
                            return (
                              <td key={c.key} className="whitespace-nowrap px-3 py-3 tabular-nums text-zinc-700">
                                {row.assignedAt ? (
                                  <span title={fmt(row.assignedAt)}>{now === null ? "" : daysAgoLabel(row.assignedAt, now)}</span>
                                ) : (
                                  <span className="text-zinc-400">—</span>
                                )}
                              </td>
                            );
                          case "remaining":
                            return <td key={c.key} className="px-3 py-3 font-medium tabular-nums text-zinc-900">{num(remainingOf(row))}</td>;
                          case "deadline": {
                            // A finished item has no days left to count: it shows the date.
                            const finished = row.status === "DONE" || row.status === "CANCELLED";
                            const left = row.deadline && !finished && now !== null ? daysLeftLabel(row.deadline, now) : null;
                            return (
                              <td key={c.key} className={cn("whitespace-nowrap px-3 py-3 tabular-nums text-zinc-700", left?.overdue && "font-medium text-red-600")}>
                                {!row.deadline || finished ? fmt(row.deadline) : <span title={fmt(row.deadline)}>{left?.label ?? ""}</span>}
                              </td>
                            );
                          }
                        }
                      })}
                      <td className="sticky right-0 bg-white py-3 pl-2 pr-3 text-right group-hover:bg-zinc-50">
                        <ActionMenu label={`Actions for item #${row.orderNumber}`} items={menuFor(row)} buttonClassName="size-7" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {footer}
        </Card>
      )}
      {dialogs}
    </div>
  );
}
