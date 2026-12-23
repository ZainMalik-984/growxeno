"use client";

import { useRef, useState, useEffect, useTransition } from "react";
import { Columns3, Check, CheckCircle2, Eye, GripVertical, RotateCcw, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { StatusBadge } from "@/components/ui/status-dot";
import { Card, PHONE_FLUSH } from "@/components/ui/card";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import { canTransitionItem, ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import { safeExternalHref } from "@/lib/orders/url-normalize";
import { cn } from "@/lib/utils";
import type { FlatOrderItemRow } from "@/lib/orders/queries";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { changeOrderItemStatusAction } from "@/lib/orders/actions";
import type { OrderItemStatus } from "@/generated/prisma/client";

function fmt(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
}

function num(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString();
}

type ColKey = "service" | "channel" | "status" | "assignee" | "start" | "current" | "completed" | "need" | "stop" | "assigned" | "deadline";

const ALL_COLS: { key: ColKey; label: string }[] = [
  { key: "service",  label: "Service"  },
  { key: "channel",  label: "Channel"  },
  { key: "status",   label: "Status"   },
  { key: "assignee", label: "Assignee" },
  { key: "start",    label: "Start"    },
  { key: "current",   label: "Current"   },
  { key: "completed", label: "Completed" },
  { key: "need",      label: "Need"      },
  { key: "stop",     label: "Stop"     },
  { key: "assigned", label: "Assigned" },
  { key: "deadline", label: "Deadline" },
];

const DEFAULT_ORDER: ColKey[] = ALL_COLS.map((c) => c.key);
const DEFAULT_VISIBLE = new Set<ColKey>(["service", "channel", "status", "assignee", "current", "need", "stop", "deadline"]);
const LS_KEY = "orders-items-columns-v2";

type SavedState = { order: ColKey[]; visible: ColKey[] };

function loadState(): { order: ColKey[]; visible: Set<ColKey> } {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedState>;
      const allKeys = new Set(ALL_COLS.map((c) => c.key));
      const order = Array.isArray(parsed.order)
        ? [...parsed.order.filter((k): k is ColKey => allKeys.has(k as ColKey)),
           ...ALL_COLS.map((c) => c.key).filter((k) => !parsed.order!.includes(k))]
        : DEFAULT_ORDER;
      const visible = Array.isArray(parsed.visible)
        ? new Set(parsed.visible.filter((k): k is ColKey => allKeys.has(k as ColKey)))
        : DEFAULT_VISIBLE;
      return { order, visible };
    }
  } catch {}
  return { order: DEFAULT_ORDER, visible: DEFAULT_VISIBLE };
}

function save(order: ColKey[], visible: Set<ColKey>) {
  try { localStorage.setItem(LS_KEY, JSON.stringify({ order, visible: [...visible] })); } catch {}
}

function SortableColItem({
  col,
  on,
  onToggle,
}: {
  col: { key: ColKey; label: string };
  on: boolean;
  onToggle: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.key });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex items-center gap-2 px-2 py-1.5 hover:bg-zinc-50"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab text-zinc-300 hover:text-zinc-500 active:cursor-grabbing touch-none"
        aria-label={`Drag to reorder ${col.label}`}
      >
        <GripVertical aria-hidden="true" className="size-3.5 shrink-0" />
      </button>
      <button
        onClick={onToggle}
        className="flex flex-1 items-center gap-2 text-left text-[13px] text-zinc-700"
      >
        <span className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border transition", on ? "border-indigo-600 bg-indigo-600" : "border-zinc-300")}>
          {on && <Check aria-hidden="true" className="size-2.5 text-white" strokeWidth={3} />}
        </span>
        {col.label}
      </button>
    </div>
  );
}

export function OrderItemsTable({ rows, canChangeStatus = false }: { rows: FlatOrderItemRow[]; canChangeStatus?: boolean }) {
  const [order, setOrder] = useState<ColKey[]>(DEFAULT_ORDER);
  const [visible, setVisible] = useState<Set<ColKey>>(DEFAULT_VISIBLE);
  // Hydrate from localStorage after mount (avoids SSR mismatch).
  useEffect(() => {
    const s = loadState();
    setOrder(s.order);
    setVisible(s.visible);
  }, []);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [confirmDoneRow, setConfirmDoneRow] = useState<FlatOrderItemRow | null>(null);

  const changeItemStatus = (itemId: string, status: OrderItemStatus, forceComplete?: boolean) => {
    startTransition(async () => {
      const result = await changeOrderItemStatusAction({ itemId, status, forceComplete });
      if (result.ok) router.refresh();
      else toast.error(result.error);
    });
  };
  const btnRef = useRef<HTMLButtonElement>(null);
  const sensors = useSensors(useSensor(PointerSensor));

  const toggle = (key: ColKey) =>
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      save(order, next);
      return next;
    });

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setOrder((prev) => {
        const next = arrayMove(prev, prev.indexOf(active.id as ColKey), prev.indexOf(over.id as ColKey));
        save(next, visible);
        return next;
      });
    }
  };

  const colDefs = order.map((k) => ALL_COLS.find((c) => c.key === k)!);
  const cols = colDefs.filter((c) => visible.has(c.key));

  return (
    <div className="space-y-3">
      {/* Columns picker */}
      <div className="flex justify-end">
        <div className="relative">
          <button
            ref={btnRef}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-medium text-zinc-700 shadow-[0_1px_1px_rgba(16,24,40,0.03)] transition hover:bg-zinc-50"
          >
            <Columns3 aria-hidden="true" className="size-3.5 text-zinc-400" />
            Columns
          </button>
          {open && (
            <>
              {/* click-outside overlay */}
              <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
              <div className="absolute right-0 top-full z-20 mt-1.5 w-48 rounded-[10px] border border-zinc-200 bg-white py-1.5 shadow-[0_8px_24px_-4px_rgba(16,24,40,0.12)]">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext items={order} strategy={verticalListSortingStrategy}>
                    {order.map((key) => {
                      const col = ALL_COLS.find((c) => c.key === key)!;
                      return (
                        <SortableColItem
                          key={key}
                          col={col}
                          on={visible.has(key)}
                          onToggle={() => toggle(key)}
                        />
                      );
                    })}
                  </SortableContext>
                </DndContext>
              </div>
            </>
          )}
        </div>
      </div>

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
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-zinc-100">
                  <th className="pl-5 pr-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500">#</th>
                  {cols.map((c) => (
                    <th key={c.key} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      {c.label}
                    </th>
                  ))}
                  <th className="pr-3 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((row) => {
                  const href = row.channelLink ? safeExternalHref(row.channelLink) : null;
                  const need = row.targetCount != null && row.startingCount != null ? row.targetCount - row.startingCount : null;
                  const progress =
                    row.startingCount != null && row.targetCount != null && row.currentCount != null && row.targetCount > row.startingCount
                      ? Math.min(100, Math.round(((row.currentCount - row.startingCount) / (row.targetCount - row.startingCount)) * 100))
                      : null;

                  const ALL_ITEM_STATUSES = Object.keys(ORDER_ITEM_STATUS_LABELS) as OrderItemStatus[];
                  const nextStatuses = canChangeStatus
                    ? ALL_ITEM_STATUSES.filter((s) => canTransitionItem(row.status, s, { asAssignedWorkerOnly: false }))
                    : [];
                  const orderedNext = [...nextStatuses.filter((s) => s !== "CANCELLED"), ...nextStatuses.filter((s) => s === "CANCELLED")];

                  const rowMenu: ActionMenuItem[] = [
                    { label: "View order", icon: Eye, href: `/orders/${row.orderId}` },
                    ...(orderedNext.length > 0 ? ["separator" as const] : []),
                    ...orderedNext.map((s) => ({
                      label: s === "PROCESSING" ? "Accept" : s === "DONE" ? "Mark done" : s === "REFILL" ? "Send to refill" : ORDER_ITEM_STATUS_LABELS[s],
                      icon: s === "CANCELLED" ? XCircle : s === "REFILL" ? RotateCcw : CheckCircle2,
                      tone: s === "CANCELLED" ? "danger" as const : "default" as const,
                      onSelect: () => {
                        if (s === "DONE" && progress !== null && progress < 100) {
                          setConfirmDoneRow(row);
                        } else {
                          changeItemStatus(row.id, s);
                        }
                      },
                    })),
                  ];

                  return (
                    <tr key={row.id} className="hover:bg-zinc-50/60">
                      <td className="whitespace-nowrap pl-5 pr-4 py-3 font-medium text-zinc-900">#{row.orderNumber}</td>
                      {cols.map((c) => {
                        switch (c.key) {
                          case "service":
                            return (
                              <td key={c.key} className="px-4 py-3">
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
                              <td key={c.key} className="px-4 py-3">
                                {href ? (
                                  <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline whitespace-nowrap">
                                    {row.channelLink}
                                  </a>
                                ) : (
                                  <span className="text-zinc-400">—</span>
                                )}
                              </td>
                            );
                          case "status":
                            return (
                              <td key={c.key} className="px-4 py-3">
                                <StatusBadge tone={ITEM_STATUS_TONE[row.status]} label={ORDER_ITEM_STATUS_LABELS[row.status]} className="px-2 py-0.5" />
                              </td>
                            );
                          case "assignee":
                            return <td key={c.key} className="px-4 py-3 text-zinc-700">{row.outsourcedWorker?.name ?? <span className="text-zinc-400">—</span>}</td>;
                          case "start":
                            return <td key={c.key} className="px-4 py-3 tabular-nums text-zinc-700">{num(row.startingCount)}</td>;
                          case "current":
                            return (
                              <td key={c.key} className="px-4 py-3 tabular-nums text-zinc-700">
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
                            return <td key={c.key} className="px-4 py-3 tabular-nums text-zinc-700">{num(completed)}</td>;
                          }
                          case "need":
                            return <td key={c.key} className="px-4 py-3 tabular-nums text-zinc-700">{num(need)}</td>;
                          case "stop":
                            return <td key={c.key} className="px-4 py-3 tabular-nums text-zinc-700">{num(row.targetCount)}</td>;
                          case "assigned":
                            return <td key={c.key} className="whitespace-nowrap px-4 py-3 text-zinc-700">{fmt(row.assignedAt)}</td>;
                          case "deadline":
                            return <td key={c.key} className="whitespace-nowrap px-4 py-3 text-zinc-700">{fmt(row.deadline)}</td>;
                        }
                      })}
                      <td className="py-3 pr-3 text-right">
                        <ActionMenu label={`Actions for item #${row.orderNumber}`} items={rowMenu} buttonClassName="size-7" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {confirmDoneRow && (
        <Modal open onClose={() => setConfirmDoneRow(null)} labelledBy="confirm-done-title" className="m-auto w-full max-w-sm rounded-[14px] border border-zinc-200/80 bg-white shadow-[0_24px_64px_-16px_rgba(16,24,40,0.35)] backdrop:bg-zinc-950/30 backdrop:backdrop-blur-[2px]">
          <div className="px-5 py-4 border-b border-zinc-100">
            <h2 id="confirm-done-title" className="text-sm font-semibold text-zinc-900">Progress is incomplete</h2>
            <p className="mt-1 text-sm text-zinc-500">
              This item is at{" "}
              <span className="font-medium text-zinc-700">
                {confirmDoneRow.startingCount != null && confirmDoneRow.targetCount != null && confirmDoneRow.currentCount != null && confirmDoneRow.targetCount > confirmDoneRow.startingCount
                  ? Math.min(100, Math.round(((confirmDoneRow.currentCount - confirmDoneRow.startingCount) / (confirmDoneRow.targetCount - confirmDoneRow.startingCount)) * 100))
                  : 0}%
              </span>
              . Marking it done will record the full target as delivered and close the item.
            </p>
          </div>
          <div className="flex justify-end gap-2 px-5 py-4">
            <Button variant="ghost" size="sm" onClick={() => setConfirmDoneRow(null)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={() => { changeItemStatus(confirmDoneRow.id, "DONE", true); setConfirmDoneRow(null); }}>Mark done</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
