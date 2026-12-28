import type { OrderItemStatus } from "@/generated/prisma/client";

/** The Order Items columns and their sums, shared by the table and its export. */

export type ItemColKey = "service" | "channel" | "status" | "assignee" | "assignedDays" | "start" | "current" | "completed" | "need" | "remaining" | "stop" | "deadline";

export const ITEM_COLS: readonly { key: ItemColKey; label: string }[] = [
  { key: "service", label: "Service" },
  { key: "channel", label: "Channel" },
  { key: "status", label: "Status" },
  { key: "assignee", label: "Assignee" },
  { key: "assignedDays", label: "Assigned" },
  { key: "start", label: "Start" },
  { key: "current", label: "Current" },
  { key: "completed", label: "Completed" },
  { key: "need", label: "Need" },
  { key: "remaining", label: "Remaining" },
  { key: "stop", label: "Stop" },
  { key: "deadline", label: "Deadline" },
];

export const DEFAULT_ITEM_COLS: readonly ItemColKey[] = ["service", "channel", "status", "assignee", "assignedDays", "current", "need", "remaining", "stop", "deadline"];

/** Where the table keeps the chosen columns in this browser. */
export const ITEM_COLS_STORAGE_KEY = "orders-items-columns-v2";

type Counts = { status: OrderItemStatus; startingCount: number | null; currentCount: number | null; targetCount: number | null };

/** Asked for: target − start. */
export function needOf(row: Counts): number | null {
  return row.targetCount != null && row.startingCount != null ? row.targetCount - row.startingCount : null;
}

/** Delivered so far: current − start, never below 0. */
export function completedOf(row: Counts): number | null {
  return row.currentCount != null && row.startingCount != null ? Math.max(0, row.currentCount - row.startingCount) : null;
}

/** Still to deliver: nothing once done; unknown without a target and a count, or once cancelled. */
export function remainingOf(row: Counts): number | null {
  if (row.status === "CANCELLED" || row.targetCount == null) return null;
  if (row.status === "DONE") return 0;
  const count = row.currentCount ?? row.startingCount;
  return count == null ? null : Math.max(0, row.targetCount - count);
}
