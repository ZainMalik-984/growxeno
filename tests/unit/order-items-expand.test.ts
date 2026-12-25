import { beforeEach, describe, expect, it, vi } from "vitest";

/** "Expand" pagination: page 2 holds pages 1 and 2 (owner request, 2026-12-25). */

const findMany = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { orderItem: { findMany: (args: unknown) => findMany(args), count: () => Promise.resolve(90) } } }));

const { listFlatOrderItems } = await import("@/lib/orders/queries");

beforeEach(() => findMany.mockReset().mockResolvedValue([]));

describe("listFlatOrderItems paging", () => {
  it("returns every page up to the asked one when expanding", async () => {
    const result = await listFlatOrderItems({ page: 3, pageSize: 25, expand: true }, { mode: "ALL" });
    expect(findMany.mock.calls[0]![0]).toMatchObject({ skip: 0, take: 75 });
    expect(result).toMatchObject({ page: 3, pageCount: 4, total: 90 });
  });

  it("returns just that page otherwise", async () => {
    await listFlatOrderItems({ page: 3, pageSize: 25 }, { mode: "ALL" });
    expect(findMany.mock.calls[0]![0]).toMatchObject({ skip: 50, take: 25 });
  });
});
