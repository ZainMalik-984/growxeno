import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** The payment dialog shows what a payment will pay before it is saved (2026-12-28). */

const actions = vi.hoisted(() => ({
  getPayContextAction: vi.fn(),
  createWorkerPaymentAction: vi.fn<(form: FormData) => Promise<{ ok: true; message: string }>>(async () => ({ ok: true, message: "Payment recorded." })),
  applyWorkerCreditAction: vi.fn<(input: unknown) => Promise<{ ok: true; message: string }>>(async () => ({ ok: true, message: "Credit used." })),
  updateWorkerPaymentAction: vi.fn(),
  deleteWorkerPaymentAction: vi.fn(),
}));
vi.mock("@/lib/finance/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/orders/item-updates", () => ({ shrinkImage: async (file: File) => file }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { PayWorkerDialog } = await import("@/components/finance/pay-worker-dialog");

const task = (itemId: string, price: number, ready = true) => ({
  itemId,
  orderId: "o1",
  orderNumber: 1,
  serviceName: `Task ${itemId}`,
  price,
  currency: "PKR",
  ready,
  stage: ready ? "earned" : "inProgress",
});

const context = (credit = 0) => ({
  ok: true,
  context: {
    credit: credit ? { PKR: [{ paymentId: "p0", available: credit }] } : {},
    tasks: [task("a", 50_000), task("b", 80_000), task("c", 30_000), task("z", 10_000, false)],
    paymentDetails: "Bank 0123",
  },
});

const sent = () => JSON.parse(actions.createWorkerPaymentAction.mock.calls[0]![0].get("data") as string);
const open = () => render(<PayWorkerDialog onClose={() => {}} fixedWorker={{ id: "w1", name: "Inzmam" }} />);

beforeAll(() => {
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  actions.getPayContextAction.mockResolvedValue(context());
});

describe("PayWorkerDialog", () => {
  it("says what the worker will see of the payment", async () => {
    open();
    expect(await screen.findByText("Inzmam can see the amount, date, reference and receipt. Notes stay with the team.")).toBeVisible();
  });

  it("previews a lump sum and sends what was shown", async () => {
    const user = userEvent.setup();
    open();
    await user.type(await screen.findByLabelText("Amount"), "1000");

    expect(screen.getByText("Marks 2 tasks paid")).toBeVisible();
    expect(screen.getByText("Pays 2 tasks · 200.00 PKR credit")).toBeVisible();
    expect(screen.getByText("1 task ready but not covered by this amount.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(sent()).toMatchObject({
      outsourcedWorkerId: "w1",
      amount: "1000",
      currency: "PKR",
      mode: "lump",
      taskIds: [],
      expected: { paid: ["a", "c"], left: 20_000 },
    });
  });

  it("totals picked tasks, less their credit", async () => {
    actions.getPayContextAction.mockResolvedValue(context(20_000));
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("radio", { name: "Pick tasks" }));
    await user.click(screen.getByRole("checkbox", { name: /Task a/ }));
    await user.click(screen.getByRole("checkbox", { name: /Task c/ }));

    expect(screen.getByText("To send 600.00 PKR · 200.00 PKR from credit")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(sent()).toMatchObject({ amount: "600.00", mode: "tasks", taskIds: ["a", "c"], expected: { paid: ["a", "c"], left: 0 } });
  });

  it("uses credit without recording a payment when it covers the picked tasks", async () => {
    actions.getPayContextAction.mockResolvedValue(context(90_000));
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("radio", { name: "Pick tasks" }));
    await user.click(screen.getByRole("checkbox", { name: /Task b/ }));

    expect(screen.queryByLabelText("Date")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Use credit" }));
    expect(actions.applyWorkerCreditAction).toHaveBeenCalledWith({
      outsourcedWorkerId: "w1",
      currency: "PKR",
      mode: "tasks",
      taskIds: ["b"],
      expected: { paid: ["b"], left: 10_000 },
    });
    expect(actions.createWorkerPaymentAction).not.toHaveBeenCalled();
  });
});
