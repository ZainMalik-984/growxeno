/**
 * Order alerts (owner request, 2026-12-31): something on an order that needs
 * attention, shown at the top of it until resolved. Pure rules shared by the
 * server and the screens, unit-tested. Writes are in alerts.ts.
 */
import type { OrderAlertAudience, OrderAlertCloseReason, OrderAlertLevel } from "@/generated/prisma/client";

export const ALERT_MAX_TEXT = 500;
export const ALERT_MAX_NOTE = 300;

export const ALERT_AUDIENCE_LABELS: Record<OrderAlertAudience, string> = {
  INTERNAL: "Internal only",
  ALL: "All",
};

/** How urgent, least first (owner request, 2027-01-02). */
export const ALERT_LEVELS = ["INFO", "WARNING", "DANGER"] as const satisfies readonly OrderAlertLevel[];
export const ALERT_LEVEL_LABELS: Record<OrderAlertLevel, string> = { INFO: "Info", WARNING: "Warning", DANGER: "Danger" };
/** What the form starts on; the database column's default too. */
export const DEFAULT_ALERT_LEVEL: OrderAlertLevel = "WARNING";

/** Most urgent first; alerts of the same level keep their order. */
export function worstFirst<T extends { level: OrderAlertLevel }>(alerts: readonly T[]): T[] {
  return [...alerts].sort((a, b) => ALERT_LEVELS.indexOf(b.level) - ALERT_LEVELS.indexOf(a.level));
}

/** The list filter: orders with any open alert, or with one of that level or audience. */
export const ALERT_FILTERS = ["any", "danger", "warning", "info", "internal", "all"] as const;
export type AlertFilter = (typeof ALERT_FILTERS)[number];
export const ALERT_FILTER_LABELS: Record<AlertFilter, string> = {
  any: "Open alert",
  danger: "Open: danger",
  warning: "Open: warning",
  info: "Open: info",
  internal: "Open: internal only",
  all: "Open: shown to workers",
};

const FILTER_MATCH: Record<AlertFilter, { audience?: OrderAlertAudience; level?: OrderAlertLevel }> = {
  any: {},
  danger: { level: "DANGER" },
  warning: { level: "WARNING" },
  info: { level: "INFO" },
  internal: { audience: "INTERNAL" },
  all: { audience: "ALL" },
};

/** The alerts that count for the filter: open ones only, never the history. */
export function openAlertWhere(filter: AlertFilter): { closedAt: null; audience?: OrderAlertAudience; level?: OrderAlertLevel } {
  return { closedAt: null, ...FILTER_MATCH[filter] };
}

export type OrderAlertRow = {
  id: string;
  audience: OrderAlertAudience;
  level: OrderAlertLevel;
  body: string;
  /** Names and the resolve note are null for anyone outside the team. */
  createdByLabel: string | null;
  createdAt: Date;
  /** Null while open. */
  closedAt: Date | null;
  closeReason: OrderAlertCloseReason | null;
  closedByLabel: string | null;
  resolutionNote: string | null;
};

/** An outsourced worker on the order, named in the form so the writer knows who reads an alert for all. */
export type OrderAlertViewer = { id: string; name: string; canSignIn: boolean };

/**
 * May add, update and resolve: the team members who write internal notes. An
 * account linked to an outsourced worker never may, whatever it was granted.
 */
export function canManageOrderAlerts(has: (permission: string) => boolean, outsourcedWorkerId: string | null): boolean {
  return !outsourcedWorkerId && has("orders.comment") && has("orders.view.all");
}

/**
 * The alerts this viewer may see. The team gets everything, history included. A
 * worker with a task on the order gets only the open alert for all, as text and
 * date. Anyone else gets nothing.
 */
export function alertsForViewer(
  alerts: readonly OrderAlertRow[],
  viewer: { internal: boolean; hasActiveTask: boolean },
): OrderAlertRow[] {
  if (viewer.internal) return [...alerts];
  if (!viewer.hasActiveTask) return [];
  // Built field by field, so a column added later is not passed on by accident.
  return alerts
    .filter((alert) => alert.closedAt === null && alert.audience === "ALL")
    .map((alert) => ({
      id: alert.id,
      audience: alert.audience,
      level: alert.level,
      body: alert.body,
      createdByLabel: null,
      createdAt: alert.createdAt,
      closedAt: null,
      closeReason: null,
      closedByLabel: null,
      resolutionNote: null,
    }));
}
