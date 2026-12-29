import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/customers",
  useSearchParams: () => new URLSearchParams(search),
}));

const { CustomerFilterBar } = await import("@/app/(app)/customers/customer-filter-bar");

describe("Customer filters", () => {
  it("applies a choice from a filter pill", async () => {
    const user = userEvent.setup();
    search = "page=3";
    render(<CustomerFilterBar initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Orders" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Active" }));
    expect(replace).toHaveBeenLastCalledWith("/customers?orders=active", { scroll: false });
  });

  it("filters by a creation date range, only once it is applied", async () => {
    const user = userEvent.setup();
    replace.mockClear();
    search = "added=custom&from=2025-03-01&to=2025-03-31";
    render(<CustomerFilterBar initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Created: 1 Mar 2025 – 31 Mar 2025" }));
    // The calendar opens on the applied range; a new click starts a new one.
    await user.click(screen.getByRole("button", { name: /March 10th, 2025/ }));
    await user.click(screen.getByRole("button", { name: /March 14th, 2025/ }));
    expect(replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(replace).toHaveBeenLastCalledWith("/customers?added=custom&from=2025-03-10&to=2025-03-14", { scroll: false });
  });

  it("swaps a chosen range for a quick choice", async () => {
    const user = userEvent.setup();
    search = "added=custom&from=2025-03-01&to=2025-03-31";
    render(<CustomerFilterBar initialSearch="" />);
    await user.click(screen.getByRole("button", { name: /^Created:/ }));
    await user.click(screen.getByRole("button", { name: "Past 7 days" }));
    expect(replace).toHaveBeenLastCalledWith("/customers?added=7d", { scroll: false });
  });

  it("names what a pill is set to and clears everything", async () => {
    const user = userEvent.setup();
    search = "q=abc&added=30d&size=50";
    render(<CustomerFilterBar initialSearch="abc" />);
    expect(screen.getByRole("button", { name: "Created: Past 30 days" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(replace).toHaveBeenLastCalledWith("/customers?size=50", { scroll: false });
  });
});
