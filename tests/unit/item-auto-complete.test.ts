import { beforeEach, describe, expect, it, vi } from "vitest";

/** The daily reading completes and accepts items that reached their target (2026-12-28). */

vi.mock("server-only", () => ({}));

let item: Record<string, unknown> | null;
const update = vi.fn<(args: { data: Record<string, unknown> }) => Promise<object>>(async () => ({}));
const activity = vi.fn<(args: { data: { actorLabel: string; action: string } }) => Promise<object>>(async () => ({}));
const post = vi.fn<(args: { data: { authorLabel: string; body: string } }) => Promise<object>>(async () => ({}));
const tx = {
  orderItem: { findUnique: vi.fn(async () => item), update },
  orderItemUpdate: { create: post },
  orderActivity: { create: activity },
  order: { findUnique: vi.fn(async () => null) },
};
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } }));
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn(async () => {}) }));

const { completeDeliveredItem } = await import("@/lib/orders/service");
const { describeActivity } = await import("@/lib/orders/describe-activity");

const base = {
  orderId: "o1",
  status: "PROCESSING",
  startingCount: 100,
  currentCount: 1100,
  targetCount: 1100,
  workerId: null,
  outsourcedWorkerId: "w1",
  finishedAt: null,
  deliveryAcceptedAt: null,
  workerCost: null,
  workerCostCurrency: "PKR",
  order: { orderNumber: 7 },
  service: { name: "Subscribers", metricType: "SUBSCRIBERS" },
  category: { name: "YouTube" },
  outsourcedWorker: { name: "Zia", userId: null },
};

const written = () => update.mock.calls[0]?.[0].data;

describe("completeDeliveredItem", () => {
  beforeEach(() => {
    update.mockClear();
    activity.mockClear();
    post.mockClear();
    item = { ...base };
  });

  it.each(["PENDING", "PROCESSING", "REFILL"])("marks a %s item at its target done and accepts it", async (status) => {
    item = { ...base, status };
    expect((await completeDeliveredItem("i1")).ok).toBe(true);
    expect(written()).toEqual({ status: "DONE", finishedAt: expect.any(Date), deliveryAcceptedAt: expect.any(Date), deliveryAcceptedById: null });
    expect(activity.mock.calls.map(([call]) => [call.data.actorLabel, call.data.action])).toEqual([
      ["Automatic", "order_item.status_changed"],
      ["Automatic", "order_item.delivery_accepted"],
    ]);
  });

  it("says so in the item's updates and in the order's history", async () => {
    await completeDeliveredItem("i1");
    expect(post).toHaveBeenCalledWith({ data: { orderItemId: "i1", authorLabel: "Automatic", body: "Marked completed automatically: YouTube shows 1,100 of 1,100 subscribers." } });
    const history = activity.mock.calls.map(([call]) => describeActivity(call.data.action, (call.data as unknown as { summary: string }).summary, call.data.actorLabel));
    expect(history.map((entry) => [entry.verb, entry.automatic, entry.actor])).toEqual([
      ["Marked completed automatically", true, null],
      ["Delivery accepted automatically", true, null],
    ]);
  });

  it("only marks an item with nobody assigned done: there is no one to accept from", async () => {
    item = { ...base, status: "PENDING", outsourcedWorkerId: null, outsourcedWorker: null };
    await completeDeliveredItem("i1");
    expect(written()).toEqual({ status: "DONE", finishedAt: expect.any(Date) });
  });

  it("accepts a done item still waiting, without finishing it again", async () => {
    item = { ...base, status: "DONE", finishedAt: new Date("2026-12-01") };
    await completeDeliveredItem("i1");
    expect(written()).toEqual({ deliveryAcceptedAt: expect.any(Date), deliveryAcceptedById: null });
  });

  it.each([
    ["short of the target", { currentCount: 1099 }],
    ["cancelled", { status: "CANCELLED" }],
    ["already accepted", { status: "DONE", deliveryAcceptedAt: new Date() }],
    ["watch hours, which YouTube doesn't report", { service: { name: "Watch Hours", metricType: "WATCH_HOURS" } }],
    ["asking for nothing", { startingCount: 1100 }],
  ])("leaves an item alone when it is %s", async (_, change) => {
    item = { ...base, ...change };
    expect((await completeDeliveredItem("i1")).ok).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });
});
