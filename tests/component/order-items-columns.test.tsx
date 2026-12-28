import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FlatOrderItemRow, OrderItemRow } from "@/lib/orders/queries";

/** The Items tab's columns: what is left, how long it's been assigned, days to the deadline (2026-12-26). */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const acceptDelivery = vi.fn<(input: { itemId: string }) => Promise<{ ok: true; message: string }>>(async () => ({ ok: true, message: "ok" }));
vi.mock("@/lib/orders/actions", () => ({ acceptItemDeliveryAction: (input: { itemId: string }) => acceptDelivery(input) }));
vi.mock("@/lib/order-updates/actions", () => ({ keepWithWorkerAction: vi.fn() }));
vi.mock("@/lib/youtube/actions", () => ({ refreshOrderItemStatsAction: vi.fn() }));

const { OrderItemsTable } = await import("@/app/(app)/orders/order-items-table");

const DAY = 86_400_000;
const row = {
  id: "item-1",
  orderId: "order-1",
  orderNumber: 1,
  serviceTitle: "Subscribers",
  categoryImageUrl: null,
  channelLink: null,
  linkStats: null,
  status: "PROCESSING",
  outsourcedWorker: { id: "w1", name: "Zia" },
  workerName: null,
  workerPaid: false,
  startingCount: 100,
  currentCount: 400,
  targetCount: 1100,
  assignedAt: new Date(Date.now() - 3 * DAY),
  deadline: new Date(Date.now() + 9 * DAY),
} as unknown as FlatOrderItemRow;

beforeEach(() => localStorage.clear());

describe("Order items table columns", () => {
  it("shows what is left, the days assigned and the days to the deadline", () => {
    render(<OrderItemsTable rows={[row]} />);
    expect(screen.getByRole("cell", { name: "700" })).toBeInTheDocument();
    expect(screen.getByText("3 days ago")).toHaveAttribute("title");
    expect(screen.getByText("9 days left")).toHaveAttribute("title");
  });

  it("counts an overdue item's days, and shows the date once it is done", () => {
    const late = { ...row, deadline: new Date(Date.now() - 2 * DAY) };
    const { unmount } = render(<OrderItemsTable rows={[late]} />);
    expect(screen.getByText("2 days overdue")).toBeInTheDocument();
    unmount();

    render(<OrderItemsTable rows={[{ ...late, status: "DONE" }]} />);
    expect(screen.queryByText(/overdue/)).toBeNull();
    expect(screen.getByRole("cell", { name: "0" })).toBeInTheDocument();
  });

  it("offers the handle, channel ID and Studio links of a YouTube channel in a menu", () => {
    const youtube = { ...row, channelLink: "https://www.youtube.com/@mkbhd", linkStats: { kind: "CHANNEL" as const, sourceId: "UC123", title: "MKBHD" } };
    render(<OrderItemsTable rows={[youtube]} />);
    expect(screen.getByRole("link", { name: "@mkbhd" })).toHaveAttribute("href", "https://www.youtube.com/@mkbhd");
    fireEvent.click(screen.getByRole("button", { name: "Links for item #1" }));
    const links = within(screen.getByRole("menu", { name: "Links for item #1" })).getAllByRole("menuitem");
    expect(links.map((link) => link.textContent)).toEqual(["@mkbhd", "Channel ID link", "Studio analytics"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://www.youtube.com/@mkbhd",
      "https://www.youtube.com/channel/UC123",
      "https://studio.youtube.com/channel/UC123/analytics/tab-overview/period-default",
    ]);
    for (const link of links) expect(link).toHaveAttribute("target", "_blank");
  });

  it("adds no link menu when there is only the link itself", () => {
    render(<OrderItemsTable rows={[{ ...row, channelLink: "https://instagram.com/someone" }]} />);
    expect(screen.queryByRole("button", { name: /Links for item/ })).toBeNull();
  });

  it("adds the new columns to a saved choice without bringing hidden ones back", () => {
    localStorage.setItem("orders-items-columns-v2", JSON.stringify({ order: ["service", "channel", "status", "assignee", "start", "current", "completed", "need", "stop", "assigned", "deadline"], visible: ["service", "deadline"] }));
    render(<OrderItemsTable rows={[row]} />);
    expect(screen.getAllByRole("columnheader").slice(0, -1).map((header) => header.textContent)).toEqual(["Service", "Assigned", "Remaining", "Deadline"]);
  });
});

describe("Order items table status and actions", () => {
  const detail = {
    id: "item-1",
    service: { id: "s1", name: "Subscribers", metricType: "SUBSCRIBERS" },
    category: { id: "c1", name: "YouTube", imageUrl: null },
    worker: null,
    outsourcedWorker: { id: "w1", name: "Zia" },
    channelLink: null,
    startingCount: 100,
    currentCount: 1100,
    targetCount: 1100,
    workerCost: "250",
    workerCostCurrency: "PKR",
    status: "DONE",
    deadline: null,
    deliveryAcceptedAt: null,
    workerPaidAt: null,
    updateCount: 0,
    hasOpenRequest: false,
    withdrawRequest: null,
    stats: null,
  } as unknown as OrderItemRow;
  const actions = {
    services: [],
    outsourcedWorkers: [],
    currentUserId: "u1",
    currentOutsourcedWorkerId: null,
    canCreate: true,
    canEdit: true,
    canAssign: true,
    canChangeStatus: true,
    canViewAll: true,
    showCosts: true,
    canMarkPaid: true,
  };
  const table = (item: OrderItemRow) => render(<OrderItemsTable rows={[{ ...row, status: item.status }]} details={{ "item-1": item }} actions={actions} />);
  const menu = () => {
    fireEvent.click(screen.getByRole("button", { name: "Actions for item #1" }));
    return within(screen.getByRole("menu", { name: "Actions for item #1" }));
  };

  it("says a done item is awaiting acceptance, and accepts it from the row's menu", () => {
    table(detail);
    expect(screen.getByText("Awaiting acceptance")).toBeInTheDocument();
    const list = menu();
    expect(list.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual([
      "View order",
      "Accept delivery",
      "Post update",
      "Change assignee",
      "Send to refill",
      "Cancel item",
      "Mark worker paid",
      "Edit item",
      "Remove item",
    ]);
    fireEvent.click(list.getByRole("menuitem", { name: "Accept delivery" }));
    expect(acceptDelivery).toHaveBeenCalledWith({ itemId: "item-1" });
  });

  it("says when the delivery is accepted, and offers it no more", () => {
    table({ ...detail, deliveryAcceptedAt: new Date() });
    expect(screen.getByText("Delivery accepted")).toBeInTheDocument();
    expect(menu().queryByRole("menuitem", { name: "Accept delivery" })).toBeNull();
  });
});
