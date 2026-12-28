import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { PaymentTabs } from "@/app/(app)/outsourced-workers/[id]/payment-tabs";

/** Payments on a worker's page (2026-12-28): one list per tab. */

const rows = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => <li key={i}>{`${prefix} ${i + 1}`}</li>);

describe("Payment tabs", () => {
  it("shows one tab's rows at a time, switched by click or arrow key", async () => {
    const user = userEvent.setup();
    render(
      <PaymentTabs
        tabs={[
          { key: "unpaid", label: "Unpaid", count: 1, rows: rows("owed", 1), empty: "No unpaid tasks." },
          { key: "paid", label: "Paid", count: 0, rows: [], empty: "No tasks marked as paid yet." },
        ]}
      />,
    );
    expect(screen.getByText("owed 1")).toBeVisible();

    await user.click(screen.getByRole("tab", { name: /^Paid/ }));
    expect(screen.getByText("No tasks marked as paid yet.")).toBeVisible();
    expect(screen.getByText("owed 1")).not.toBeVisible();

    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: /Unpaid/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("owed 1")).toBeVisible();
  });

  it("holds back a long list until asked", async () => {
    render(<PaymentTabs tabs={[{ key: "paid", label: "Paid", count: 12, rows: rows("task", 12), empty: "" }]} />);
    expect(screen.queryByText("task 9")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Show all 12" }));
    expect(screen.getByText("task 12")).toBeInTheDocument();
  });
});
