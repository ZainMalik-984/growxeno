import { beforeEach, describe, expect, it, vi } from "vitest";

/** Marking an order item's worker pay as already paid (2026-11-18). */

vi.mock("server-only", () => ({}));

let item: Record<string, unknown> | null;
const update = vi.fn(async () => ({}));
// What the worker has been paid and what of it is on this item (2026-12-28).
let payments: { id: string; amount: string; currency: string; allocations: { amount: string }[] }[] = [];
let onItem: { paymentId: string; amount: string; payment: { outsourcedWorkerId: string; currency: string } }[] = [];
const allocate = vi.fn(async () => ({}));
const deallocate = vi.fn(async () => ({}));
const tx = {
  $queryRaw: vi.fn(async () => []),
  workerPayment: { findMany: vi.fn(async () => payments) },
  workerPaymentAllocation: { findMany: vi.fn(async () => onItem), createMany: allocate, deleteMany: deallocate },
  orderItem: { findUnique: vi.fn(async () => item), update },
  orderActivity: { create: vi.fn(async () => ({})) },
  auditLog: { create: vi.fn(async () => ({})) },
};
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } }));
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn(async () => {}) }));

const { setItemWorkerPaid } = await import("@/lib/orders/service");

const actor = { user: { id: "u1", email: "a@b.c", fullName: "Admin" }, permissions: new Set<string>() } as never;
const base = {
  orderId: "o1",
  workerCost: { toString: () => "250" },
  workerCostCurrency: "PKR",
  workerPaidAt: null,
  order: { orderNumber: 7 },
  service: { name: "Watch Hours" },
  category: { name: "YouTube" },
  outsourcedWorkerId: "w1",
  outsourcedWorker: { name: "Inzmam" },
  worker: null,
};

describe("setItemWorkerPaid", () => {
  beforeEach(() => {
    update.mockClear();
    allocate.mockClear();
    deallocate.mockClear();
    payments = [];
    onItem = [];
    item = { ...base };
  });

  it("stamps the item as paid", async () => {
    expect((await setItemWorkerPaid(actor, "i1", true)).ok).toBe(true);
    expect(update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { workerPaidAt: expect.any(Date), workerPaidById: "u1" } });
  });

  it("clears it again", async () => {
    item = { ...base, workerPaidAt: new Date() };
    expect((await setItemWorkerPaid(actor, "i1", false)).ok).toBe(true);
    expect(update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { workerPaidAt: null, workerPaidById: null } });
  });

  it("asks which money paid it when the worker holds credit, and changes nothing yet", async () => {
    payments = [{ id: "p1", amount: "1000", currency: "PKR", allocations: [{ amount: "600" }] }];
    const result = await setItemWorkerPaid(actor, "i1", true);
    expect(result).toEqual({
      ok: true,
      data: { question: { kind: "method", worker: "Inzmam", credit: "400.00", price: "250.00", currency: "PKR", canUseCredit: true } },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("takes it from the credit, or leaves the credit alone, as chosen", async () => {
    payments = [{ id: "p1", amount: "1000", currency: "PKR", allocations: [] }];
    expect((await setItemWorkerPaid(actor, "i1", true, { method: "outside" })).ok).toBe(true);
    expect(allocate).not.toHaveBeenCalled();
    expect((await setItemWorkerPaid(actor, "i1", true, { method: "credit" })).ok).toBe(true);
    expect(allocate).toHaveBeenCalledWith({ data: [{ paymentId: "p1", orderItemId: "i1", amount: "250.00" }] });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("won't use credit that doesn't cover the whole item", async () => {
    payments = [{ id: "p1", amount: "100", currency: "PKR", allocations: [] }];
    expect(await setItemWorkerPaid(actor, "i1", true, { method: "credit" })).toEqual({
      ok: false,
      error: "The worker's credit doesn't cover this task.",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("sees a payment that paid the item just before, and adds no more money to it", async () => {
    payments = [{ id: "p1", amount: "1000", currency: "PKR", allocations: [] }];
    // The first read only finds whom to lock; the one after the lock is what counts.
    tx.orderItem.findUnique.mockResolvedValueOnce({ ...base }).mockResolvedValueOnce({ ...base, workerPaidAt: new Date() });
    expect((await setItemWorkerPaid(actor, "i1", true, { method: "credit" })).ok).toBe(true);
    expect(allocate).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("says where the money goes before undoing a payment's item", async () => {
    item = { ...base, workerPaidAt: new Date() };
    onItem = [{ paymentId: "p1", amount: "250", payment: { outsourcedWorkerId: "w1", currency: "PKR" } }];
    expect(await setItemWorkerPaid(actor, "i1", false)).toEqual({
      ok: true,
      data: { question: { kind: "release", worker: "Inzmam", amount: "250.00", currency: "PKR" } },
    });
    expect(deallocate).not.toHaveBeenCalled();
    expect((await setItemWorkerPaid(actor, "i1", false, { confirmed: true })).ok).toBe(true);
    expect(deallocate).toHaveBeenCalledWith({ where: { orderItemId: "i1" } });
    expect(update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { workerPaidAt: null, workerPaidById: null } });
  });

  it("needs a worker and some pay", async () => {
    item = { ...base, outsourcedWorker: null };
    expect(await setItemWorkerPaid(actor, "i1", true)).toEqual({ ok: false, error: "No worker is assigned to this item." });
    item = { ...base, workerCost: null };
    expect(await setItemWorkerPaid(actor, "i1", true)).toEqual({ ok: false, error: "This item has no worker pay to mark as paid." });
    expect(update).not.toHaveBeenCalled();
  });
});
