import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OrdersTableRow } from "@/app/(app)/orders/orders-table";

/** The desktop columns of the orders table: choosing them, and the order date (2026-12-26). */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/orders/actions", () => ({ changeOrderItemStatusAction: vi.fn(), deleteOrderAction: vi.fn() }));
vi.mock("@/lib/order-updates/actions", () => ({
  getItemUpdatesAction: vi.fn(),
  postItemUpdateAction: vi.fn(),
  requestScreenshotsAction: vi.fn(),
  requestWithdrawAction: vi.fn(),
  keepWithWorkerAction: vi.fn(),
}));
vi.mock("@/lib/youtube/actions", () => ({ refreshOrderItemStatsAction: vi.fn() }));

const { OrdersTable } = await import("@/app/(app)/orders/orders-table");

const row: OrdersTableRow = {
  id: "order-1",
  orderNumber: 1,
  customerName: "Said",
  status: "PENDING",
  statusLabel: "Pending",
  statusTone: "neutral",
  deadline: null,
  finished: false,
  isOverdue: false,
  itemCount: 0,
  // 20:00 UTC is already the next day in Pakistan.
  orderDate: new Date("2026-12-20T20:00:00Z"),
  amountLabel: "32 USD",
  progressPercent: null,
  channels: [],
  openRequests: 0,
  withdrawRequests: 0,
  items: [],
};

beforeEach(() => localStorage.clear());

describe("Orders table columns", () => {
  it("shows the days since the order, with the date in Pakistan time on hover", () => {
    render(<OrdersTable rows={[{ ...row, orderDate: new Date(Date.now() - 5 * 86_400_000) }]} showCustomer showAmount />);
    expect(screen.getByText("5 days ago")).toBeInTheDocument();
  });

  it("puts the Pakistan date in the hover text", () => {
    render(<OrdersTable rows={[row]} showCustomer showAmount />);
    expect(screen.getByTitle("21 Dec 2026")).toHaveAttribute("href", "/orders/order-1");
  });

  it("links the order date header to the next sort", () => {
    render(<OrdersTable rows={[row]} showCustomer showAmount orderDateSort={{ direction: "date", href: "/orders?sort=-date" }} />);
    expect(screen.getByRole("link", { name: "Order date" })).toHaveAttribute("href", "/orders?sort=-date");
  });

  it("hides a column and remembers it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<OrdersTable rows={[row]} showCustomer showAmount />);
    await user.click(screen.getByRole("button", { name: "Columns" }));
    await user.click(within(screen.getByRole("group", { name: "Columns" })).getByRole("checkbox", { name: "Order date" }));
    // Hidden on desktop only: the phone card always shows the age.
    expect(screen.getByTitle("21 Dec 2026")).toHaveClass("md:hidden");
    unmount();

    render(<OrdersTable rows={[row]} showCustomer showAmount />);
    expect(screen.getByTitle("21 Dec 2026")).toHaveClass("md:hidden");
  });

  it("offers no Amount column to someone who may not see prices", async () => {
    const user = userEvent.setup();
    render(<OrdersTable rows={[row]} showCustomer showAmount={false} />);
    await user.click(screen.getByRole("button", { name: "Columns" }));
    expect(within(screen.getByRole("group", { name: "Columns" })).queryByRole("checkbox", { name: "Amount" })).toBeNull();
  });
});
