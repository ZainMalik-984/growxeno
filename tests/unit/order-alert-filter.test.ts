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
const { listOrders } = await import("@/lib/orders/queries");
const { fetchExportItems } = await import("@/app/(app)/orders/export-items-actions");

beforeEach(() => {
  vi.clearAllMocks();
  outsourcedWorkerId = null;
});

describe("the open-alert filter", () => {
  it("counts open alerts only, for one audience when picked", () => {
    expect(openAlertWhere("any")).toEqual({ closedAt: null });
    expect(openAlertWhere("internal")).toEqual({ closedAt: null, audience: "INTERNAL" });
    expect(openAlertWhere("all")).toEqual({ closedAt: null, audience: "ALL" });
    expect(openAlertWhere("danger")).toEqual({ closedAt: null, level: "DANGER" });
  });

  it("narrows the orders list", async () => {
    await listOrders({ alert: "any" }, { mode: "ALL" });
    expect(orderWhere).toHaveBeenCalledWith({ AND: [{ alerts: { some: { closedAt: null } } }] });
  });

  it("narrows the items export for the team", async () => {
    await fetchExportItems({ alert: "internal" });
    expect(itemWhere).toHaveBeenCalledWith({ AND: [{ order: { alerts: { some: { closedAt: null, audience: "INTERNAL" } } } }] });
  });

  it("is ignored for an outsourced worker's account, so alerts can't be probed", async () => {
    outsourcedWorkerId = "w1";
    await fetchExportItems({ alert: "internal" });
    expect(itemWhere).toHaveBeenCalledWith({});
  });
});
