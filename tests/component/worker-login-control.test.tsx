import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

/** The portal access action in a worker's header: invite, resend, or nothing. */

const invite = vi.fn(async () => ({ ok: true as const, message: "Invitation sent." }));
const resend = vi.fn(async () => ({ ok: true as const, message: "A new invitation is on its way." }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/outsourced-workers/actions", () => ({
  inviteOutsourcedWorkerToLoginAction: () => invite(),
  resendOutsourcedWorkerInviteAction: () => resend(),
}));

const { OutsourcedWorkerLoginControl } = await import("@/app/(app)/outsourced-workers/[id]/outsourced-worker-login-control");

describe("Portal access", () => {
  it("offers an invite when there is none", async () => {
    render(<OutsourcedWorkerLoginControl workerId="w" hasLogin={false} invitePending={false} invitedAt={null} email="zee@example.com" />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Invite to log in" }));
    expect(invite).toHaveBeenCalled();
  });

  it("offers Resend, with when it was sent, until they set a password", async () => {
    render(
      <OutsourcedWorkerLoginControl workerId="w" hasLogin invitePending invitedAt={new Date("2026-11-11T22:40:00Z")} email="zee@example.com" />,
    );
    expect(screen.getByText(/Sent 12 Nov, 03:40 PKT/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Resend invitation" }));
    expect(resend).toHaveBeenCalled();
  });

  it("offers nothing once they have set a password, or with no email to invite", () => {
    const { container, rerender } = render(
      <OutsourcedWorkerLoginControl workerId="w" hasLogin invitePending={false} invitedAt={null} email="zee@example.com" />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<OutsourcedWorkerLoginControl workerId="w" hasLogin={false} invitePending={false} invitedAt={null} email={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
