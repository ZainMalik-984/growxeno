import { beforeEach, describe, expect, it, vi } from "vitest";

/** Stopping an outsourced worker splits the item: theirs at what they did, the rest to another (2026-12-28). */

vi.mock("server-only", () => ({}));

let item: Record<string, unknown>;
const update = vi.fn<(args: { data: Record<string, unknown> }) => Promise<object>>(async () => ({}));
const create = vi.fn<(args: { data: Record<string, unknown> }) => Promise<{ id: string }>>(async () => ({ id: "new" }));
const closeRequests = vi.fn(async () => ({}));
const tx = {
  // The worker's payments are locked and any money on the item is applied again (2026-12-28): none here.
  $queryRaw: vi.fn(async () => []),
  workerPaymentAllocation: { findMany: vi.fn(async () => []) },
  orderItem: { findUnique: vi.fn(async () => item), update, create },
  orderItemUpdate: { findUnique: vi.fn(async () => null), updateMany: closeRequests },
  outsourcedWorker: { findUnique: vi.fn(async () => ({ name: "Inzmam", isActive: true, userId: null })) },
  orderActivity: { create: vi.fn(async () => ({})) },
  order: { findUnique: vi.fn(async () => null) },
};
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } }));
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/order-updates/service", () => ({ notifyEveryoneOnItem: vi.fn(async () => {}) }));

const { reassignRemainder } = await import("@/lib/orders/service");

const actor = { user: { id: "u1", email: "a@b.c", fullName: "Admin" }, permissions: new Set<string>() } as never;
const base = {
  id: "i1",
  orderId: "o1",
  status: "PROCESSING",
  startingCount: 200,
  currentCount: 700,
  targetCount: 1200,
  outsourcedWorkerId: "w1",
  workerCost: { toString: () => "2000" },
  workerCostCurrency: "PKR",
  order: { orderNumber: 7, deadline: new Date() },
  service: { name: "Subscribers", metricType: "SUBSCRIBERS", category: { name: "YouTube" } },
  outsourcedWorker: { name: "Amarish", userId: null },
};
const stop = { itemId: "i1", outsourcedWorkerId: "w2", cost: "1000", costCurrency: "PKR", previousWorkerCost: "1000" };

describe("reassignRemainder without a request", () => {
  beforeEach(() => {
    update.mockClear();
    create.mockClear();
    item = { ...base };
  });

  it("closes the item at what was delivered and creates the rest for the new worker", async () => {
    expect((await reassignRemainder(actor, stop)).ok).toBe(true);
    expect(update.mock.calls[0]![0].data).toMatchObject({ status: "DONE", targetCount: 700, workerCost: "1000" });
    expect(create.mock.calls[0]![0].data).toMatchObject({ startingCount: 700, currentCount: 700, targetCount: 1200, outsourcedWorkerId: "w2", workerCost: "1000" });
    expect(closeRequests).toHaveBeenCalled();
  });

  it.each([
    ["no outsourced worker has it", { outsourcedWorkerId: null, outsourcedWorker: null }, "No outsourced worker is assigned to this item."],
    ["it is done", { status: "DONE" }, "This task is already finished or cancelled."],
    ["the target is reached", { currentCount: 1200 }, "Nothing is left to reassign: the target is reached. Mark it done instead."],
  ])("refuses when %s", async (_, change, error) => {
    item = { ...base, ...change };
    expect(await reassignRemainder(actor, stop)).toEqual({ ok: false, error });
    expect(create).not.toHaveBeenCalled();
  });
});
