import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OwnPayments } from "@/components/finance/own-payments";
import type { WorkerPaymentRow } from "@/lib/finance/queries";

/** An outsourced worker's own payments on their dashboard (2026-12-28). */

vi.mock("server-only", () => ({}));

const payment = (day: number): WorkerPaymentRow => ({
  id: `p${day}`,
  workerId: null,
  outsourcedWorkerId: "w1",
  workerName: "Amarish",
  amount: "1000",
  currency: "PKR",
  paymentDate: new Date(Date.UTC(2026, 11, day)),
  reference: `TXN-${day}`,
  notes: "team only",
  createdByName: "Admin Person",
  receiptIds: [],
  tasks: [{ itemId: "i1", orderId: "o1", orderNumber: 7, serviceName: "YouTube · Subscribers", amount: 600 }],
  applied: 600,
  unused: 400,
});

describe("OwnPayments", () => {
  afterEach(cleanup);

  it("shows the payment and what it covered, without the team's notes or names", () => {
    const { container } = render(<OwnPayments payments={[payment(5)]} />);
    expect(screen.getByText("5 Dec 2026")).toBeTruthy();
    expect(screen.getByText("TXN-5")).toBeTruthy();
    expect(screen.getByText("#7 · YouTube · Subscribers")).toBeTruthy();
    expect(container.textContent).not.toContain("team only");
    expect(container.textContent).not.toContain("Admin Person");
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
  });

  it("folds older payments away, and says so when there are none", () => {
    render(<OwnPayments payments={[5, 4, 3, 2, 1].map(payment)} />);
    expect(screen.getByText("2 older payments")).toBeTruthy();
    cleanup();
    render(<OwnPayments payments={[]} />);
    expect(screen.getByText("Payments made to you show up here.")).toBeTruthy();
  });
});
