import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { toOrdersTableRows } from "@/app/(app)/orders/order-table-rows";
import type { OrderListRow } from "@/lib/orders/queries";
import { orderVisibility } from "@/lib/orders/visibility";

const row: OrderListRow = {
  id: "o1",
  orderNumber: 7,
  status: "PENDING",
  source: "FIVERR",
  customerName: "Said",
  customerEmail: null,
  customerPhone: null,
  customerWhatsapp: null,
  fiverrProfileName: "growxeno_pro",
  externalReference: "FO123",
  orderDate: null,
  notes: null,
  deadline: null,
  totalAmount: "10",
  currency: "USD",
  itemCount: 0,
  items: [],
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

// Wide permissions on purpose: even then an outsourced worker's list must not carry where the order came from.
const everything = orderVisibility(() => true);

describe("orders list source", () => {
  it("is included for the team", () => {
    const [team] = toOrdersTableRows([row], { identity: { userId: "u1", outsourcedWorkerId: null }, visibility: everything, canChangeItemStatus: true });
    expect(team?.source).toEqual({ kind: "FIVERR", profileName: "growxeno_pro", reference: "FO123" });
  });

  it("is never included for an outsourced worker", () => {
    const [worker] = toOrdersTableRows([row], { identity: { userId: "u2", outsourcedWorkerId: "w1" }, visibility: everything, canChangeItemStatus: true });
    expect(worker?.source).toBeNull();
  });
});
