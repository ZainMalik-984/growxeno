import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** The items export popup: it starts from the Items view's filters and columns, and changes neither. */

const row = {
  orderNumber: 7,
  serviceName: "YouTube Subscribers",
  channelLink: null,
  status: "Processing",
  assigneeName: "Zia",
  startingCount: 100,
  currentCount: 400,
  completed: 300,
  need: 1000,
  remaining: 700,
  targetCount: 1100,
  deadline: null,
  assignedAt: null,
};
const fetchItems = vi.fn<(input: Record<string, unknown>) => Promise<{ ok: true; rows: (typeof row)[]; total: number }>>(async () => ({ ok: true, rows: [row], total: 1 }));
vi.mock("@/app/(app)/orders/export-items-actions", () => ({ fetchExportItems: (input: Record<string, unknown>) => fetchItems(input) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/orders", useSearchParams: () => new URLSearchParams() }));
const sheet = vi.fn((rows: string[][]) => rows);
const writeFile = vi.fn();
vi.mock("xlsx", () => ({ utils: { aoa_to_sheet: (rows: string[][]) => sheet(rows), book_new: () => ({}), book_append_sheet: vi.fn() }, writeFile }));

const { ExportItemsModal } = await import("@/app/(app)/orders/export-items-modal");

const KEY = "orders-items-columns-v2";
const saved = JSON.stringify({ order: ["status", "service", "channel", "assignee", "assignedDays", "start", "current", "completed", "need", "remaining", "stop", "deadline"], visible: ["status", "service"] });
const workers = [{ id: "w1", name: "Zia" }];
const screenFilters = { search: "mkbhd", itemStatus: "REFILL" as const, outsourcedWorkerId: "w1", pay: "unpaid" as const };

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

beforeEach(() => {
  localStorage.clear();
  fetchItems.mockClear();
  sheet.mockClear();
});

const headers = () => screen.getAllByRole("columnheader", { hidden: true }).slice(1).map((header) => header.textContent);
const button = (name: string | RegExp) => screen.getByRole("button", { name, hidden: true });
const open = () => fireEvent.click(screen.getByRole("button", { name: "Export items" }));

async function fetchRows() {
  fireEvent.click(button("Fetch items"));
  await screen.findByText("1 item");
}

describe("Items export", () => {
  it("closes from the button on top", () => {
    render(<ExportItemsModal outsourcedWorkers={workers} showPay screen={null} />);
    open();
    const dialog = screen.getByRole("dialog", { hidden: true });
    fireEvent.click(button("Close"));
    expect(dialog).not.toHaveAttribute("open");
  });

  it("starts from the view's filters and saved columns", async () => {
    localStorage.setItem(KEY, saved);
    render(<ExportItemsModal outsourcedWorkers={workers} showPay screen={screenFilters} />);
    open();
    await fetchRows();
    expect(fetchItems).toHaveBeenCalledWith({ search: "mkbhd", itemStatus: ["REFILL"], outsourcedWorkerId: "w1", workerPay: "unpaid" });
    expect(headers()).toEqual(["Order #", "Status", "Service"]);
  });

  it("copies and saves the chosen columns, leaving the table's own choice alone", async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText");
    localStorage.setItem(KEY, saved);
    render(<ExportItemsModal outsourcedWorkers={workers} showPay screen={screenFilters} />);
    open();
    await fetchRows();

    fireEvent.click(screen.getByRole("checkbox", { name: "Assignee", hidden: true }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Service", hidden: true }));
    expect(headers()).toEqual(["Order #", "Status", "Assignee"]);
    expect(localStorage.getItem(KEY)).toBe(saved);

    await user.click(button("Copy"));
    expect(copy).toHaveBeenCalledWith("Order #\tStatus\tAssignee\n7\tProcessing\tZia");
    fireEvent.click(button("Export Excel"));
    await waitFor(() => expect(writeFile).toHaveBeenCalled());
    expect(sheet).toHaveBeenCalledWith([["Order #", "Status", "Assignee"], ["7", "Processing", "Zia"]]);
  });

  it("drops fetched rows once a filter changes, and reopens with the view's filters", async () => {
    render(<ExportItemsModal outsourcedWorkers={workers} showPay screen={screenFilters} />);
    open();
    await fetchRows();
    fireEvent.click(screen.getByRole("checkbox", { name: "Done", hidden: true }));
    expect(screen.queryByRole("button", { name: "Export Excel", hidden: true })).toBeNull();

    open();
    expect(screen.getByRole("checkbox", { name: "Done", hidden: true })).not.toBeChecked();
  });

  it("starts with the active items from the Orders view, and offers pay only to those who see costs", async () => {
    render(<ExportItemsModal outsourcedWorkers={workers} showPay={false} screen={null} />);
    open();
    expect(screen.queryByRole("group", { name: "Worker pay", hidden: true })).toBeNull();
    await fetchRows();
    expect(fetchItems).toHaveBeenCalledWith({ search: undefined, itemStatus: ["PENDING", "PROCESSING", "REFILL"], outsourcedWorkerId: undefined, workerPay: undefined });
  });
});
