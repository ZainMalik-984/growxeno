import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Worker payments matched to tasks, and the credit left over (2026-12-28).
 * The database is a small in-memory stand-in with just the calls these make.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn(async () => {}) }));

const { allocate, planPayment } = await import("@/lib/finance/allocation");
const { recordPayment, changePayment, removePayment, applyCredit } = await import("@/lib/finance/payment-service");
const { resettleItem, releaseItem } = await import("@/lib/finance/settlement");

type Item = {
  id: string;
  workerCost: string;
  workerCostCurrency: string;
  outsourcedWorkerId: string;
  workerPaidAt: Date | null;
  status: string;
  deliveryAcceptedAt: Date | null;
};
type Payment = { id: string; outsourcedWorkerId: string; amount: string; currency: string; requestId: string; receiptPaths: string[] };
type Allocation = { paymentId: string; orderItemId: string; amount: string };

let items: Item[];
let payments: Payment[];
let allocations: Allocation[];

const rowsOfPayment = (id: string) => allocations.filter((row) => row.paymentId === id);

const tx = {
  $queryRaw: async () => [],
  outsourcedWorker: { findUnique: async () => ({ name: "Inzmam" }) },
  orderActivity: { createMany: async () => ({}) },
  workerPayment: {
    findMany: async () => payments.map((payment) => ({ ...payment, allocations: rowsOfPayment(payment.id) })),
    findUnique: async ({ where }: { where: { id?: string; requestId?: string } }) => {
      const found = payments.find((payment) => (where.id ? payment.id === where.id : payment.requestId === where.requestId));
      if (!found) return null;
      return {
        ...found,
        workerId: null,
        paymentDate: new Date("2026-12-01"),
        reference: null,
        notes: null,
        worker: null,
        outsourcedWorker: { name: "Inzmam" },
        allocations: rowsOfPayment(found.id),
      };
    },
    create: async ({ data }: { data: Omit<Payment, "id"> }) => {
      const id = `p${payments.length + 1}`;
      payments.push({ ...data, id });
      return { id, worker: null, outsourcedWorker: { name: "Inzmam" } };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Payment> }) => Object.assign(payments.find((p) => p.id === where.id)!, data),
    delete: async ({ where }: { where: { id: string } }) => {
      if (rowsOfPayment(where.id).length) throw new Error("restricted");
      payments = payments.filter((payment) => payment.id !== where.id);
    },
  },
  orderItem: {
    findMany: async ({ where }: { where: { workerCostCurrency?: string } }) =>
      items
        .filter((item) => !item.workerPaidAt && Number(item.workerCost) > 0)
        .filter((item) => !where.workerCostCurrency || item.workerCostCurrency === where.workerCostCurrency)
        .map((item) => ({ ...item, order: { id: "o1", orderNumber: 1 }, service: { name: item.id, category: { name: "YouTube" } } })),
    findUnique: async ({ where }: { where: { id: string } }) => items.find((item) => item.id === where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Partial<Item> }) => Object.assign(items.find((i) => i.id === where.id)!, data),
    updateMany: async ({ where, data }: { where: { id: { in: string[] }; workerPaidAt?: null }; data: Partial<Item> }) => {
      const hit = items.filter((item) => where.id.in.includes(item.id) && (where.workerPaidAt === undefined || !item.workerPaidAt));
      hit.forEach((item) => Object.assign(item, data));
      return { count: hit.length };
    },
  },
  workerPaymentAllocation: {
    createMany: async ({ data }: { data: Allocation[] }) => void allocations.push(...data),
    findMany: async ({ where }: { where: { orderItemId: string } }) =>
      allocations
        .filter((row) => row.orderItemId === where.orderItemId)
        .map((row) => ({ ...row, payment: payments.find((payment) => payment.id === row.paymentId)! })),
    deleteMany: async ({ where }: { where: { orderItemId: string | { in: string[] } } }) => {
      const ids = typeof where.orderItemId === "string" ? [where.orderItemId] : where.orderItemId.in;
      allocations = allocations.filter((row) => !ids.includes(row.orderItemId));
    },
  },
} as never;

const actor = { user: { id: "u1", email: "a@b.c", fullName: "Admin" }, permissions: new Set<string>() } as never;

/** Items in the order they were finished: the order they are paid in. */
function task(id: string, price: number, extra: Partial<Item> = {}): Item {
  return {
    id,
    workerCost: String(price),
    workerCostCurrency: "PKR",
    outsourcedWorkerId: "w1",
    workerPaidAt: null,
    status: "DONE",
    deliveryAcceptedAt: new Date(),
    ...extra,
  };
}

let requests = 0;
const pay = (amount: string, extra: Record<string, unknown> = {}) =>
  recordPayment(tx, actor, {
    outsourcedWorkerId: "w1",
    amount,
    currency: "PKR",
    paymentDate: new Date("2026-12-01"),
    requestId: `r${++requests}`,
    receiptPaths: [],
    mode: "lump",
    taskIds: [],
    expected: null,
    ...extra,
  });

const paid = () => items.filter((item) => item.workerPaidAt).map((item) => item.id);
const sumOf = (rows: Allocation[]) => rows.reduce((total, row) => total + Number(row.amount), 0);
/** Money paid minus money on tasks. */
const credit = () => payments.reduce((total, payment) => total + Number(payment.amount), 0) - sumOf(allocations);
const setPrice = (id: string, price: number) => (items.find((item) => item.id === id)!.workerCost = String(price));

beforeEach(() => {
  items = [task("a", 500), task("b", 800), task("c", 300)];
  payments = [];
  allocations = [];
});

describe("matching money to tasks", () => {
  it("skips a task that doesn't fit and pays a later one that does", () => {
    const plan = allocate([{ paymentId: "p1", available: 850 }], [{ itemId: "a", price: 500 }, { itemId: "b", price: 800 }, { itemId: "c", price: 300 }]);
    expect(plan).toMatchObject({ paid: ["a", "c"], skipped: ["b"], left: 50 });
  });

  it("uses older money first and can cover one task from two payments", () => {
    const plan = allocate(
      [{ paymentId: "old", available: 200 }, { paymentId: "new", available: 1000 }],
      [{ itemId: "a", price: 500 }],
    );
    expect(plan.allocations).toEqual([
      { paymentId: "old", itemId: "a", amount: 200 },
      { paymentId: "new", itemId: "a", amount: 300 },
    ]);
    expect(plan.left).toBe(700);
  });

  it("lump sums pay only ready tasks; picking can pay an unfinished one", () => {
    const candidates = [{ itemId: "a", price: 500, ready: true }, { itemId: "z", price: 100, ready: false }];
    expect(planPayment({ credit: [], amount: 1000, candidates, mode: "lump" }).paid).toEqual(["a"]);
    expect(planPayment({ credit: [], amount: 100, candidates, mode: "tasks", selected: new Set(["z"]) }).paid).toEqual(["z"]);
  });
});

describe("recording a payment", () => {
  it("pays what fits, oldest first, and keeps the rest as credit", async () => {
    const result = await pay("1000");
    expect(paid()).toEqual(["a", "c"]);
    expect(result).toMatchObject({ paid: 2, left: 20_000 });
    expect(credit()).toBe(200);
  });

  it("adds the credit to the next payment", async () => {
    await pay("1000");
    await pay("600");
    expect(paid()).toEqual(["a", "b", "c"]);
    expect(sumOf(allocations.filter((row) => row.orderItemId === "b"))).toBe(800);
    expect(allocations.filter((row) => row.orderItemId === "b").map((row) => row.paymentId)).toEqual(["p1", "p2"]);
    expect(credit()).toBe(0);
  });

  it("records the same submission once", async () => {
    await pay("500", { requestId: "same" });
    expect(await pay("500", { requestId: "same" })).toMatchObject({ duplicate: true });
    expect(payments).toHaveLength(1);
  });

  it("refuses when what it would pay is not what was shown", async () => {
    await expect(pay("1000", { expected: { paid: ["a", "b"], left: 0 } })).rejects.toThrow("Something changed");
    expect(payments).toHaveLength(0);
  });

  it("refuses picked tasks the money doesn't cover, or that are already paid", async () => {
    await expect(pay("100", { mode: "tasks", taskIds: ["a"] })).rejects.toThrow("doesn't cover");
    await pay("500", { mode: "tasks", taskIds: ["a"] });
    await expect(pay("500", { mode: "tasks", taskIds: ["a"] })).rejects.toThrow("Something changed");
  });

  it("never mixes currencies", async () => {
    items.push(task("usd", 10, { workerCostCurrency: "USD" }));
    await pay("5000");
    expect(paid()).not.toContain("usd");
  });

  it("uses credit for tasks finished later, with no new payment", async () => {
    items = [task("a", 500)];
    await pay("900");
    items.push(task("d", 400));
    await applyCredit(tx, actor, { outsourcedWorkerId: "w1", currency: "PKR", mode: "lump", taskIds: [], expected: null });
    expect(paid()).toEqual(["a", "d"]);
    expect(payments).toHaveLength(1);
    expect(credit()).toBe(0);
  });
});

describe("after a task changes", () => {
  beforeEach(async () => {
    await pay("1000"); // pays a (500) and c (300); 200 credit
  });

  it("returns the difference when its pay is lowered", async () => {
    setPrice("a", 400);
    await resettleItem(tx, actor, "a");
    expect(paid()).toContain("a");
    expect(credit()).toBe(300);
  });

  it("stays paid when the credit covers a raise, and not when it doesn't", async () => {
    setPrice("a", 700);
    await resettleItem(tx, actor, "a");
    expect(paid()).toContain("a");
    expect(credit()).toBe(0);
    setPrice("a", 900);
    await resettleItem(tx, actor, "a");
    expect(paid()).not.toContain("a");
    expect(credit()).toBe(700);
  });

  it("leaves it alone when the pay is the same", async () => {
    const before = JSON.stringify(allocations);
    await resettleItem(tx, actor, "a");
    expect(JSON.stringify(allocations)).toBe(before);
  });

  it("gives the money back as credit when the task leaves the worker", async () => {
    await releaseItem(tx, actor, "a");
    expect(credit()).toBe(700);
  });
});

describe("editing and deleting a payment", () => {
  const change = (id: string, amount: string, currency = "PKR") =>
    changePayment(tx, actor, {
      id,
      outsourcedWorkerId: "w1",
      amount,
      currency,
      paymentDate: new Date("2026-12-01"),
      addReceiptPaths: [],
      removeReceiptIds: [],
    });

  it("can't go below what is on tasks, or change currency, once it paid some", async () => {
    await pay("1000");
    await expect(change("p1", "799.99")).rejects.toThrow("800.00 PKR");
    await expect(change("p1", "1000", "USD")).rejects.toThrow("currency can't change");
    await change("p1", "800");
    expect(credit()).toBe(0);
  });

  it("makes its tasks unpaid again, returning another payment's share to credit", async () => {
    await pay("1000"); // p1: a and c, 200 over
    await pay("600"); // p2: b, with p1's 200
    await removePayment(tx, actor, "p2");
    expect(paid()).toEqual(["a", "c"]);
    expect(credit()).toBe(200);
    await removePayment(tx, actor, "p1");
    expect(paid()).toEqual([]);
    expect(payments).toEqual([]);
    expect(allocations).toEqual([]);
  });
});
