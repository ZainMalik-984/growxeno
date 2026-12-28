import { beforeEach, describe, expect, it, vi } from "vitest";

/** The items export: the Items view's filters, under the viewer's permissions. */

let permissions = new Set<string>();
const list = vi.fn();
vi.mock("@/lib/auth/authorize", () => ({
  authorizeAction: async () => ({ ok: true, actor: { permissions, user: { id: "u1" }, outsourcedWorkerId: null } }),
}));
vi.mock("@/lib/orders/queries", () => ({ listFlatOrderItems: (...args: unknown[]) => list(...args) }));

const { fetchExportItems } = await import("@/app/(app)/orders/export-items-actions");

const item = {
  orderNumber: 7,
  serviceName: "YouTube Subscribers",
  channelLink: null,
  status: "PROCESSING",
  outsourcedWorker: null,
  workerName: "Sana",
  workerPaid: true,
  startingCount: 100,
  currentCount: 400,
  targetCount: 1100,
  deadline: new Date("2026-12-30T00:00:00Z"),
  assignedAt: null,
};

const filters = { search: " mkbhd ", workerPay: "unpaid" as const, itemStatus: ["PENDING" as const, "REFILL" as const] };

beforeEach(() => {
  permissions = new Set(["orders.view", "orders.view.all", "finance.worker_payments.view"]);
  list.mockReset().mockResolvedValue({ rows: [item], total: 1 });
});

describe("fetchExportItems", () => {
  it("passes the view's filters on and returns the table's columns", async () => {
    const result = await fetchExportItems(filters);
    expect(list.mock.calls[0]![0]).toEqual({ search: "mkbhd", workerPay: "unpaid", itemStatus: ["PENDING", "REFILL"], outsourcedWorkerId: undefined });
    expect(result).toMatchObject({ ok: true, total: 1, rows: [{ assigneeName: "Sana", need: 1000, completed: 300, remaining: 700 }] });
    // Nothing about money leaves the server.
    expect(JSON.stringify(result)).not.toMatch(/paid|cost|amount|customer/i);
  });

  it("drops the pay filter for someone who may not see costs", async () => {
    permissions = new Set(["orders.view", "orders.view.all"]);
    await fetchExportItems(filters);
    expect(list.mock.calls[0]![0].workerPay).toBeUndefined();
  });

  it("is refused to someone who may not see order details", async () => {
    permissions = new Set(["orders.view"]);
    expect(await fetchExportItems(filters)).toMatchObject({ ok: false });
    expect(list).not.toHaveBeenCalled();
  });
});
