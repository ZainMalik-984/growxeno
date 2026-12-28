import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

/** Signing out shows that the click registered (2026-12-28). */

const signOut = vi.fn(() => new Promise<void>(() => {}));
vi.mock("@/lib/auth/actions", () => ({ signOut }));

const { UserMenu } = await import("@/components/layout/user-menu");

describe("UserMenu sign out", () => {
  it("says it is signing out, once, and stays open meanwhile", async () => {
    const user = userEvent.setup();
    render(<UserMenu fullName="Grow Xeno" email="team@example.com" roleNames={[]} />);
    await user.click(screen.getByRole("button", { name: /Grow Xeno/ }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    const item = screen.getByRole("menuitem", { name: "Signing out…" });
    expect(item).toBeDisabled();
    await user.click(item);
    await user.keyboard("{Escape}");
    await user.click(document.body);
    expect(screen.getByRole("menuitem", { name: "Signing out…" })).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
