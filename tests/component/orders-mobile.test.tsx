import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { OrdersTableRow } from "@/app/(app)/orders/orders-table";

/** The phone layout of the Orders page (2026-11-11): order cards and the filter sheet. */

const changeStatus = vi.fn<(input: { itemId: string; status: string }) => Promise<{ ok: true; message: string }>>(async () => ({
  ok: true,
  message: "ok",
}));
const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/orders/actions", () => ({
  changeOrderItemStatusAction: (input: { itemId: string; status: string }) => changeStatus(input),
}));

vi.mock("@/lib/order-updates/actions", () => ({
  getItemUpdatesAction: vi.fn(async () => ({ ok: false, error: "Not in this test." })),
  postItemUpdateAction: vi.fn(),
  requestScreenshotsAction: vi.fn(),
  requestWithdrawAction: vi.fn(),
  keepWithWorkerAction: vi.fn(),
}));
vi.mock("@/lib/youtube/actions", () => ({ refreshOrderItemStatsAction: vi.fn() }));

const { OrdersTable } = await import("@/app/(app)/orders/orders-table");
const { OrderFilterBar } = await import("@/app/(app)/orders/order-filter-bar");

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

function order(overrides: Partial<OrdersTableRow> = {}): OrdersTableRow {
  return {
    id: "order-3",
    orderNumber: 3,
    customerName: "Said",
    status: "PENDING",
    statusLabel: "Processing",
    statusTone: "progress",
    deadline: null,
    finished: false,
    isOverdue: false,
    itemCount: 1,
    amountLabel: "32 USD",
    progressPercent: 12,
    channels: [{ href: "https://www.youtube.com/@samir", label: "youtube.com/@samir", title: "Samir B" }],
    openRequests: 0,
    withdrawRequests: 0,
    items: [
      {
        id: "item-1",
        orderId: "order-1",
        status: "PROCESSING" as const,
        channel: null,
        canAccept: false,
        serviceName: "Youtube · Watch Hours",
        assigneeLabel: "Inzmam",
        statusLabel: "Processing",
        statusTone: "progress",
        metricLabel: "watch hours",
        startingCount: 655,
        currentCount: 775,
        targetCount: 1655,
      },
    ],
    ...overrides,
  };
}

/** The orders list: one row per order, the same markup on phones and desktop (2026-11-15). */
const cards = () => within(screen.getByRole("list", { name: "Orders" }));

describe("Orders list", () => {
  it("shows one row per order that opens the order", () => {
    render(<OrdersTable rows={[order()]} showCustomer showAmount />);
    const card = cards();
    expect(card.getByRole("link", { name: "Open order #3" })).toHaveAttribute("href", "/orders/order-3");
    expect(card.getByRole("img", { name: "12% done" })).toBeInTheDocument();
    // The customer leads the row; the order number is only a fallback when there is no name.
    expect(card.queryByText("#3")).not.toBeInTheDocument();
    expect(card.getByText("Said")).toBeInTheDocument();
    expect(card.getByText("Youtube · Watch Hours")).toBeInTheDocument();
    expect(card.getByText("Samir B")).toBeInTheDocument();
    expect(card.getAllByText("Processing").length).toBeGreaterThan(0);
    expect(card.getAllByText("32 USD").length).toBeGreaterThan(0);
  });

  it("shows the category logo and the service's own name when given", () => {
    const base = order().items[0]!;
    render(<OrdersTable rows={[order({ items: [{ ...base, serviceTitle: "Watch Hours", categoryName: "Youtube", categoryImageUrl: null }] })]} showCustomer showAmount />);
    expect(cards().getByText("Watch Hours")).toBeInTheDocument();
    expect(cards().queryByText("Youtube · Watch Hours")).toBeNull();
  });

  it("opens the items with who has them and delivered out of needed", async () => {
    const user = userEvent.setup();
    render(<OrdersTable rows={[order()]} showCustomer showAmount />);
    await user.click(cards().getByRole("button", { name: "Show the items of order #3" }));
    const items = within(screen.getByRole("list", { name: "Items of order #3" }));
    expect(items.getByText("Inzmam")).toBeInTheDocument();
    expect(items.getByText(/of 1,000 watch hours/)).toHaveTextContent("120 of 1,000 watch hours · now 775");
  });

  it("shows the Fiverr profile name for a Fiverr order", () => {
    render(<OrdersTable rows={[order({ source: { kind: "FIVERR", profileName: "growxeno_pro", reference: null } })]} showCustomer showAmount />);
    // Shown on hover from the icon, not inline.
    expect(cards().getByRole("img", { name: "Fiverr, growxeno_pro" })).toBeInTheDocument();
    expect(cards().getByRole("tooltip")).toHaveTextContent("growxeno_pro");
  });

  it("opens an External order's source details from its button", async () => {
    const user = userEvent.setup();
    render(
      <OrdersTable
        rows={[
          order({
            source: {
              kind: "EXTERNAL",
              reference: "WA-77",
              orderDate: new Date("2026-11-10T10:00:00Z"),
              notes: "Came in on WhatsApp",
              customer: { name: "Said", email: "said@example.com", phone: null, whatsappNumber: null },
            },
          }),
        ]}
        showCustomer
        showAmount
      />,
    );
    await user.click(cards().getByRole("button", { name: "External order details" }));
    // The popup must not sit inside a paragraph (a hydration error, 2026-11-15).
    expect(screen.getByRole("dialog", { hidden: true }).closest("p")).toBeNull();
    const dialog = within(screen.getByRole("dialog", { hidden: true }));
    expect(dialog.getByText("WA-77")).toBeInTheDocument();
    expect(dialog.getByText("said@example.com")).toBeInTheDocument();
    expect(dialog.getByText("Came in on WhatsApp")).toBeInTheDocument();
  });

  it("puts the progress in the source tooltip", () => {
    render(<OrdersTable rows={[order({ progressPercent: 42, source: { kind: "FIVERR", profileName: "growxeno_pro", reference: null } })]} showCustomer showAmount />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Progress42%");
  });

  it("shows no source when the viewer may not see it", () => {
    render(<OrdersTable rows={[order({ source: null })]} showCustomer showAmount />);
    expect(cards().queryByRole("button", { name: "External order details" })).toBeNull();
    expect(cards().queryByRole("tooltip")).toBeNull();
  });

  it("lets the team post an update on an item from the list", async () => {
    const user = userEvent.setup();
    render(<OrdersTable canPostUpdates rows={[order()]} showCustomer showAmount />);
    await user.click(cards().getByRole("button", { name: "Actions for order #3" }));
    expect(within(screen.getByRole("menu", { name: "Actions for order #3" })).getByRole("menuitem", { name: "Post update" })).toBeInTheDocument();
  });

  it("shows new updates on the order and its item", async () => {
    const user = userEvent.setup();
    const base = order().items[0]!;
    render(<OrdersTable canPostUpdates rows={[order({ unreadUpdates: 1, items: [{ ...base, unreadUpdates: 1 }] })]} showCustomer showAmount />);
    expect(cards().getByRole("button", { name: "1 new update. Open" })).toBeInTheDocument();
    await user.click(cards().getByRole("button", { name: "Show the items of order #3" }));
    expect(within(screen.getByRole("list", { name: "Items of order #3" })).getByRole("button", { name: "1 new update. Open" })).toBeInTheDocument();
  });

  it("flags an order whose worker can't continue", () => {
    render(<OrdersTable rows={[order({ withdrawRequests: 1 })]} showCustomer showAmount />);
    expect(cards().getByText("Can't continue")).toBeInTheDocument();
  });

  it("flags an order whose worker is waiting on screenshots", () => {
    render(<OrdersTable rows={[order({ openRequests: 1 })]} showCustomer showAmount />);
    expect(cards().getByText("Screenshots requested")).toBeInTheDocument();
  });

  it("hides the customer and amount when the viewer may not see them", () => {
    render(<OrdersTable rows={[order({ customerName: null, amountLabel: null })]} showCustomer={false} showAmount={false} />);
    expect(cards().queryByText("Said")).toBeNull();
    expect(cards().queryByText("32 USD")).toBeNull();
  });

  it("names the extra services and offers Accept on the worker's own pending items in the menu", async () => {
    const user = userEvent.setup();
    const base = order().items[0]!;
    render(
      <OrdersTable
        rows={[
          order({
            itemCount: 2,
            items: [
              { ...base, id: "p1", canAccept: true, statusLabel: "Pending" },
              { ...base, id: "p2", serviceName: "Youtube · Subscribers", canAccept: true, statusLabel: "Pending" },
            ],
          }),
        ]}
        showCustomer
        showAmount
      />,
    );
    expect(cards().getByText("+1 more")).toBeInTheDocument();
    await user.click(cards().getByRole("button", { name: "Actions for order #3" }));
    const menu = within(screen.getByRole("menu", { name: "Actions for order #3" }));
    expect(menu.getByRole("menuitem", { name: "Open order" })).toHaveAttribute("href", "/orders/order-3");
    await user.click(menu.getByRole("menuitem", { name: "Accept 2 tasks" }));
    expect(changeStatus).toHaveBeenCalledWith({ itemId: "p1", status: "PROCESSING" });
    expect(changeStatus).toHaveBeenCalledWith({ itemId: "p2", status: "PROCESSING" });
  });
});

describe("Order filters on a phone", () => {
  const pickers = { workers: [], outsourcedWorkers: [], services: [], categories: [] };

  it("opens a sheet with source tabs and applies one", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} />);
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const sheet = screen.getByRole("dialog", { hidden: true });
    expect(within(sheet).getByRole("heading", { name: "Filters", hidden: true })).toBeInTheDocument();
    const sourceTabs = within(sheet).getByRole("group", { name: "Source", hidden: true });
    await user.click(within(sourceTabs).getByRole("button", { name: "Fiverr", hidden: true }));
    expect(replace).toHaveBeenLastCalledWith("/orders?source=FIVERR", { scroll: false });
    expect(within(sheet).queryByRole("group", { name: "Assignment", hidden: true })).toBeNull();
    for (const name of ["Overdue", "Due today", "Due this week", "Has links"]) {
      expect(screen.queryByRole("button", { name, hidden: true })).toBeNull();
    }
    await user.click(within(sheet).getByRole("button", { name: "Show results", hidden: true }));
    expect(sheet).not.toHaveAttribute("open");
  });

  it("filters by Fiverr account when the list is given (admins and employees)", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} fiverrAccounts={[{ id: "11111111-1111-4111-8111-111111111111", label: "Alina" }]} />);
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const sheet = within(screen.getByRole("dialog", { hidden: true }));
    await user.click(sheet.getByRole("button", { name: "Fiverr account: Any account", hidden: true }));
    await user.click(sheet.getByRole("button", { name: "Alina", hidden: true }));
    expect(replace).toHaveBeenLastCalledWith("/orders?fiverrAccount=11111111-1111-4111-8111-111111111111", { scroll: false });
  });

  it("has no Fiverr account filter without the list", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} />);
    await user.click(screen.getByRole("button", { name: "Filter" }));
    expect(within(screen.getByRole("dialog", { hidden: true })).queryByRole("button", { name: /^Fiverr account/, hidden: true })).toBeNull();
  });

  it("counts the active filters on the Filter button", () => {
    search = "overdue=1&source=FIVERR&q=abc&status=PENDING&sort=date";
    render(<OrderFilterBar initialSearch="abc" {...pickers} />);
    // Search text and the status tab are on screen already, and sorting is not a filter.
    expect(screen.getByRole("button", { name: "Filter, 2 on" })).toBeInTheDocument();
  });

  it("keeps worker requests inside the filters", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} showRequests />);
    expect(screen.queryByRole("button", { name: "Worker requests" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(screen.getAllByRole("button", { name: "Worker requests" })[0]!);
    expect(replace).toHaveBeenLastCalledWith("/orders?screenshots=1", { scroll: false });
  });

  it("clears the search and filters from the cross in the search box", async () => {
    const user = userEvent.setup();
    search = "q=abc&source=FIVERR&sort=date";
    render(<OrderFilterBar initialSearch="abc" {...pickers} />);
    await user.click(screen.getAllByRole("button", { name: "Clear search and filters" })[0]!);
    expect(replace).toHaveBeenCalledWith("/orders?sort=date", { scroll: false });
  });

  it("does not bring the filters back once a search has been cleared", async () => {
    const user = userEvent.setup();
    // The address stays as it was, as it does until the new page arrives.
    search = "q=abc&source=FIVERR";
    render(<OrderFilterBar initialSearch="abc" {...pickers} />);
    replace.mockClear();
    await user.click(screen.getAllByRole("button", { name: "Clear search and filters" })[0]!);
    // Longer than the search box waits before it searches.
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(replace.mock.calls).toEqual([["/orders", { scroll: false }]]);
  });

  it("picks a category by its logo, named for screen readers", async () => {
    const user = userEvent.setup();
    search = "";
    replace.mockClear();
    render(<OrderFilterBar initialSearch="" {...pickers} categories={[{ id: "cat-1", label: "Youtube", imageUrl: null }]} />);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const tabs = within(screen.getByRole("group", { name: "Category" }));
    expect(tabs.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    // The logo only: no name written on the tab.
    expect(tabs.queryByText("Youtube")).not.toBeInTheDocument();
    await user.click(tabs.getByRole("button", { name: "Youtube" }));
    expect(replace).toHaveBeenLastCalledWith("/orders?category=cat-1", { scroll: false });
  });

  it("keeps a search typed just before a filter was picked", async () => {
    search = "mode=items";
    render(<OrderFilterBar initialSearch="" {...pickers} showPay />);
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    replace.mockClear();
    // Back to back, so a slow machine cannot let the search debounce run in between.
    fireEvent.change(screen.getAllByRole("searchbox")[0]!, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Unpaid" }));
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(replace.mock.calls).toEqual([["/orders?mode=items&q=abc&pay=unpaid", { scroll: false }]]);
  });

  const categories = [
    { id: "cat-1", label: "Youtube", imageUrl: null },
    { id: "cat-2", label: "Facebook", imageUrl: null },
  ];
  const services = [
    { id: "s-1", label: "Watch Hours", group: "Youtube" },
    { id: "s-2", label: "Page Likes", group: "Facebook" },
  ];

  it("offers no service filter until a category is picked", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} categories={categories} services={services} />);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("button", { name: /^Service:/ })).toBeNull();
  });

  it("lists the picked category's services, and drops the service with the category", async () => {
    const user = userEvent.setup();
    search = "category=cat-1";
    render(<OrderFilterBar initialSearch="" {...pickers} categories={categories} services={services} />);
    await user.click(screen.getByRole("button", { name: "Service: Any service" }));
    const choices = within(screen.getByRole("dialog", { name: "Service" }));
    expect(choices.getByRole("button", { name: "Any service" })).toHaveAttribute("aria-pressed", "true");
    expect(choices.queryByRole("button", { name: "Page Likes" })).toBeNull();
    await user.click(choices.getByRole("button", { name: "Watch Hours" }));
    expect(screen.queryByRole("dialog", { name: "Service" })).toBeNull();
    expect(replace).toHaveBeenLastCalledWith("/orders?category=cat-1&service=s-1", { scroll: false });

    search = "category=cat-1&service=s-1";
    await user.click(within(screen.getByRole("group", { name: "Category" })).getByRole("button", { name: "Facebook" }));
    expect(replace).toHaveBeenLastCalledWith("/orders?category=cat-2", { scroll: false });
  });

  it("shows a dashboard date filter as a pill that removes it", async () => {
    const user = userEvent.setup();
    search = "overdue=1";
    render(<OrderFilterBar initialSearch="" {...pickers} />);
    await user.click(screen.getAllByRole("button", { name: "Overdue" })[0]!);
    expect(replace).toHaveBeenLastCalledWith("/orders", { scroll: false });
  });

  it("sorts by order date or deadline from the sort menu", async () => {
    const user = userEvent.setup();
    search = "";
    render(<OrderFilterBar initialSearch="" {...pickers} showSort />);
    await user.click(screen.getByRole("button", { name: "Sort orders" }));
    const menu = within(screen.getByRole("menu", { name: "Sort orders" }));
    expect(menu.getByRole("menuitemradio", { name: "Default order" })).toHaveAttribute("aria-checked", "true");
    await user.click(menu.getByRole("menuitemradio", { name: "Order date: oldest first" }));
    expect(replace).toHaveBeenLastCalledWith("/orders?sort=date", { scroll: false });
  });
});
