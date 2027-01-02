import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Order alerts (2026-12-31): who may write and read them, one open alert per
 * audience, and a stale screen overwriting nothing.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn(async () => undefined) }));

type Alert = { id: string; orderId: string; audience: "INTERNAL" | "ALL"; body: string; closedAt: Date | null; [key: string]: unknown };
const db = { alerts: [] as Alert[], activity: [] as Array<{ action: string; summary: string }> };

const matches = (alert: Alert, where: Partial<Alert>) => Object.entries(where).every(([key, value]) => alert[key] === value);

const tx = {
  order: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (where.id === "order-1" ? { orderNumber: 42 } : null)) },
  orderAlert: {
    findFirst: vi.fn(async ({ where }: { where: Partial<Alert> }) => {
      const alert = db.alerts.find((a) => matches(a, where));
      return alert ? { body: alert.body, audience: alert.audience, order: { orderNumber: 42 } } : null;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Partial<Alert>; data: Partial<Alert> }) => {
      const found = db.alerts.filter((a) => matches(a, where));
      found.forEach((a) => Object.assign(a, data));
      return { count: found.length };
    }),
    create: vi.fn(async ({ data }: { data: Omit<Alert, "id" | "closedAt"> }) => {
      // The database's unique (openOrderId, audience).
      if (db.alerts.some((a) => a.openOrderId === data.openOrderId && a.audience === data.audience)) throw Object.assign(new Error("unique"), { code: "P2002" });
      const alert = { ...data, id: `alert-${db.alerts.length + 1}`, closedAt: null } as Alert;
      db.alerts.push(alert);
      return alert;
    }),
  },
  orderActivity: {
    create: vi.fn(async ({ data }: { data: { action: string; summary: string } }) => {
      db.activity.push(data);
    }),
  },
};

// A failed transaction leaves no trace, as the real one would.
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $transaction: async (fn: (t: typeof tx) => unknown) => {
      const before = { alerts: db.alerts.map((a) => ({ ...a })), activity: [...db.activity] };
      try {
        return await fn(tx);
      } catch (error) {
        Object.assign(db, before);
        throw error;
      }
    },
  },
}));

const { raiseOrderAlert, resolveOrderAlert } = await import("@/lib/orders/alerts");
const { alertsForViewer, canManageOrderAlerts } = await import("@/lib/orders/alert-rules");

const TEAM = ["orders.view", "orders.view.all", "orders.comment"];
const actor = (permissions: string[] = TEAM, outsourcedWorkerId: string | null = null) =>
  ({ user: { id: "user-1", fullName: "Sara", email: "sara@example.test" }, permissions: new Set(permissions), outsourcedWorkerId }) as never;

const raise = (body: string, audience: "INTERNAL" | "ALL", replacesAlertId: string | null = null, level: "INFO" | "WARNING" | "DANGER" = "WARNING") =>
  raiseOrderAlert(actor(), { orderId: "order-1", body, audience, level, replacesAlertId });
const open = () => db.alerts.filter((a) => a.closedAt === null).map((a) => [a.audience, a.body]);

beforeEach(() => {
  vi.clearAllMocks();
  db.alerts = [];
  db.activity = [];
});

describe("who may manage alerts", () => {
  it("needs both commenting and sight of every order", () => {
    const has = (keys: string[]) => (key: string) => keys.includes(key);
    expect(canManageOrderAlerts(has(TEAM), null)).toBe(true);
    expect(canManageOrderAlerts(has(["orders.view", "orders.comment"]), null)).toBe(false);
    expect(canManageOrderAlerts(has(["orders.view", "orders.view.all"]), null)).toBe(false);
  });

  it("never lets an outsourced worker, whatever the account was granted", async () => {
    expect(canManageOrderAlerts(() => true, "w1")).toBe(false);
    const result = await raiseOrderAlert(actor(TEAM, "w1"), { orderId: "order-1", body: "x", audience: "ALL", level: "WARNING", replacesAlertId: null });
    expect(result.ok).toBe(false);
    expect(await resolveOrderAlert(actor(TEAM, "w1"), { orderId: "order-1", alertId: "alert-1" })).toMatchObject({ ok: false });
    expect(tx.orderAlert.create).not.toHaveBeenCalled();
    expect(tx.orderAlert.updateMany).not.toHaveBeenCalled();
  });
});

describe("raising and updating", () => {
  it("keeps one open alert for each audience side by side", async () => {
    expect((await raise("Client has not paid", "INTERNAL")).ok).toBe(true);
    expect((await raise("New link in the item note", "ALL")).ok).toBe(true);
    expect(open()).toEqual([
      ["INTERNAL", "Client has not paid"],
      ["ALL", "New link in the item note"],
    ]);
  });

  it("saves the level, and an update can change it", async () => {
    await raise("Late", "ALL", null, "INFO");
    await raise("Late", "ALL", "alert-1", "DANGER");
    expect(db.alerts.map((a) => [a.level, a.closedAt === null])).toEqual([
      ["INFO", false],
      ["DANGER", true],
    ]);
  });

  it("refuses a second open alert for the same audience and keeps the first", async () => {
    await raise("First", "ALL");
    expect(await raise("Second", "ALL")).toEqual({ ok: false, error: "There is already an open alert for them. Reload to see it." });
    expect(open()).toEqual([["ALL", "First"]]);
    expect(db.activity).toHaveLength(1);
  });

  it("updates by closing the old version as replaced", async () => {
    await raise("Old", "ALL");
    expect((await raise("  New  ", "ALL", "alert-1")).ok).toBe(true);
    expect(open()).toEqual([["ALL", "New"]]);
    expect(db.alerts[0]).toMatchObject({ closeReason: "REPLACED", closedByLabel: "Sara", openOrderId: null });
    expect(db.activity.at(-1)).toMatchObject({ action: "order.alert_updated", summary: "Sara updated the alert for all on order #42: New" });
  });

  it("refuses an update from a screen opened before someone else changed the alert", async () => {
    await raise("Old", "ALL");
    await raise("Newer", "ALL", "alert-1");
    expect(await raise("Stale", "ALL", "alert-1")).toEqual({ ok: false, error: "This alert changed. Reload to see the latest." });
    expect(open()).toEqual([["ALL", "Newer"]]);
  });

  it("leaves the old alert open when the other audience's slot is taken", async () => {
    await raise("Team note", "INTERNAL");
    await raise("Worker note", "ALL");
    expect((await raise("Moved", "ALL", "alert-1")).ok).toBe(false);
    expect(open()).toEqual([
      ["INTERNAL", "Team note"],
      ["ALL", "Worker note"],
    ]);
  });

  it("refuses blank and over-long text, and an order that is gone", async () => {
    expect((await raise("   ", "ALL")).ok).toBe(false);
    expect((await raise("a".repeat(501), "ALL")).ok).toBe(false);
    expect(await raiseOrderAlert(actor(), { orderId: "gone", body: "x", audience: "ALL", level: "WARNING", replacesAlertId: null })).toEqual({
      ok: false,
      error: "That order no longer exists.",
    });
    expect(db.alerts).toEqual([]);
  });
});

describe("resolving", () => {
  it("closes it once, with the note", async () => {
    await raise("Fix the link", "ALL");
    expect((await resolveOrderAlert(actor(), { orderId: "order-1", alertId: "alert-1", note: " Fixed " })).ok).toBe(true);
    expect(db.alerts[0]).toMatchObject({ closeReason: "RESOLVED", resolutionNote: "Fixed", openOrderId: null });
    expect(db.activity.at(-1)?.summary).toBe("Sara resolved the alert for all on order #42: Fix the link — Fixed");

    expect(await resolveOrderAlert(actor(), { orderId: "order-1", alertId: "alert-1" })).toEqual({
      ok: false,
      error: "That alert was already resolved or replaced.",
    });
  });

  it("does not find an alert through another order's id", async () => {
    await raise("Fix the link", "ALL");
    expect((await resolveOrderAlert(actor(), { orderId: "order-2", alertId: "alert-1" })).ok).toBe(false);
    expect(open()).toHaveLength(1);
  });
});

describe("alertsForViewer", () => {
  const row = (id: string, audience: "INTERNAL" | "ALL", closed = false) => ({
    id,
    audience,
    level: "WARNING" as const,
    body: `body ${id}`,
    createdByLabel: "Sara",
    createdAt: new Date("2026-12-31T10:00:00Z"),
    closedAt: closed ? new Date("2026-12-31T11:00:00Z") : null,
    closeReason: closed ? ("RESOLVED" as const) : null,
    closedByLabel: closed ? "Ahmed" : null,
    resolutionNote: closed ? "secret note" : null,
  });
  const alerts = [row("internal", "INTERNAL"), row("all", "ALL"), row("old", "ALL", true)];

  it("gives the team everything", () => {
    expect(alertsForViewer(alerts, { internal: true, hasActiveTask: false })).toHaveLength(3);
  });

  it("gives a worker on the order only the open alert for all, without names", () => {
    const seen = alertsForViewer(alerts, { internal: false, hasActiveTask: true });
    expect(seen.map((a) => a.id)).toEqual(["all"]);
    const wire = JSON.stringify(seen);
    for (const secret of ["Sara", "Ahmed", "secret note", "body internal", "body old"]) expect(wire).not.toContain(secret);
  });

  it("gives nothing to someone with no live task on the order", () => {
    expect(alertsForViewer(alerts, { internal: false, hasActiveTask: false })).toEqual([]);
  });
});
