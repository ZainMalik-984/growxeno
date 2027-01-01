import { beforeEach, describe, expect, it, vi } from "vitest";

/** The open-alert filter on the orders and items lists (2027-01-02): open ones only, the team only. */

vi.mock("server-only", () => ({}));

const orderWhere = vi.fn();
const itemWhere = vi.fn();
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    order: {
      count: vi.fn(async () => 0),
      findMany: vi.fn(async ({ where }: { where: unknown }) => {
        orderWhere(where);
        return [];
      }),
    },
    orderItem: {
      count: vi.fn(async () => 0),
      findMany: vi.fn(async ({ where }: { where: unknown }) => {
        itemWhere(where);
        return [];
      }),
    },
  },
}));

let outsourcedWorkerId: string | null = null;
vi.mock("@/lib/auth/authorize", () => ({
  authorizeAction: vi.fn(async () => ({
    ok: true,
    actor: { user: { id: "user-1" }, permissions: new Set(["orders.view", "orders.view.all"]), outsourcedWorkerId },
  })),
}));

const { openAlertWhere } = await import("@/lib/orders/alert-rules");
const { listFlatOrderItems, listOrders } = await import("@/lib/orders/queries");
const { fetchExportItems } = await import("@/app/(app)/orders/export-items-actions");

beforeEach(() => {
  vi.clearAllMocks();
  outsourcedWorkerId = null;
});

describe("the open-alert filter", () => {
  it("counts open alerts only, matching level and audience on the same alert when picked", () => {
    expect(openAlertWhere({})).toEqual({ closedAt: null });
    expect(openAlertWhere({ audience: "INTERNAL" })).toEqual({ closedAt: null, audience: "INTERNAL" });
    expect(openAlertWhere({ level: "DANGER", audience: "ALL" })).toEqual({ closedAt: null, level: "DANGER", audience: "ALL" });
  });

  it("narrows the orders list", async () => {
    await listOrders({ alert: {} }, { mode: "ALL" });
    expect(orderWhere).toHaveBeenCalledWith({ AND: [{ alerts: { some: { closedAt: null } } }] });
  });

  it("narrows the items export for the team", async () => {
    await fetchExportItems({ alert: { level: "INFO" } });
    expect(itemWhere).toHaveBeenCalledWith({ AND: [{ order: { alerts: { some: { closedAt: null, level: "INFO" } } } }] });
  });

  it("is ignored for an outsourced worker's account, so alerts can't be probed", async () => {
    outsourcedWorkerId = "w1";
    await fetchExportItems({ alert: {} });
    expect(itemWhere).toHaveBeenCalledWith({});
  });
});

describe("the Orders filters on the items export", () => {
  const id = "22222222-2222-4222-8222-222222222222";

  it("narrows items by their own service and category, and by their order's source", async () => {
    await fetchExportItems({ more: { categoryId: id, serviceId: id, source: "FIVERR" } });
    expect(itemWhere).toHaveBeenCalledWith({ AND: [{ serviceId: id }, { categoryId: id }, { order: { source: "FIVERR" } }] });
  });

  it("drops a filter this actor may not use: the Fiverr account needs the order's parties", async () => {
    await fetchExportItems({ more: { fiverrAccountId: id } });
    expect(itemWhere).toHaveBeenCalledWith({});
  });
});

describe("the Orders filters on the items list", () => {
  it("matches employee, requests, nobody assigned and Fiverr account", async () => {
    await listFlatOrderItems({ workerId: "w", screenshotRequests: true, assigned: "0", fiverrAccountId: "f" }, { mode: "ALL" });
    expect(itemWhere).toHaveBeenCalledWith({
      AND: [
        { workerId: "w" },
        { updates: { some: { isRequest: true, resolvedAt: null } } },
        { workerId: null, outsourcedWorkerId: null },
        { order: { fiverrAccountId: "f" } },
      ],
    });
  });

  it("takes the dates from the order, leaving closed orders out of overdue", async () => {
    await listFlatOrderItems({ overdue: true, dueThisWeek: true }, { mode: "ALL" });
    const range = { order: { deadline: expect.any(Object) } };
    expect(itemWhere).toHaveBeenCalledWith({
      AND: [range, { order: { status: { notIn: ["DELIVERED", "FINALIZED", "CANCELLED"] } } }, range],
    });
  });
});
