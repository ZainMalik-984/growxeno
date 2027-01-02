import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { OrderAlertRow } from "@/lib/orders/alert-rules";

const raise = vi.fn<(input: unknown) => Promise<{ ok: true; message: string } | { ok: false; error: string }>>(async () => ({ ok: true, message: "Alert added." }));
const resolve = vi.fn<(input: unknown) => Promise<{ ok: true; message: string }>>(async () => ({ ok: true, message: "Alert resolved." }));
const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/orders/actions", () => ({
  raiseOrderAlertAction: (input: unknown) => raise(input),
  resolveOrderAlertAction: (input: unknown) => resolve(input),
}));

const { OrderAlertBanner } = await import("@/app/(app)/orders/[id]/order-alert-banner");
const { OrderAlertButton } = await import("@/app/(app)/orders/[id]/order-alert-button");
const { OrderFilterBar } = await import("@/app/(app)/orders/order-filter-bar");

beforeAll(() => {
  // jsdom has no <dialog> methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => vi.clearAllMocks());

const alert = (overrides: Partial<OrderAlertRow> = {}): OrderAlertRow => ({
  id: "a1",
  audience: "ALL",
  level: "WARNING",
  body: "Use the new channel link",
  createdByLabel: "Sara",
  createdAt: new Date("2026-12-31T09:20:00Z"),
  closedAt: null,
  closeReason: null,
  closedByLabel: null,
  resolutionNote: null,
  ...overrides,
});
const viewers = [
  { id: "w1", name: "Inzmam", canSignIn: true },
  { id: "w2", name: "Zia", canSignIn: false },
];

describe("adding an alert", () => {
  it("asks who should see it, with nothing preselected", async () => {
    const user = userEvent.setup();
    render(<OrderAlertButton orderId="o1" alerts={[]} canManage viewers={viewers} />);
    await user.click(screen.getByRole("button", { name: "Alert" }));

    await user.type(screen.getByRole("textbox", { name: "What needs attention?" }), "New link");
    const save = screen.getByRole("button", { name: "Save alert" });
    expect(save).toBeDisabled();
    for (const name of [/Internal only/, /All, including/]) expect(screen.getByRole("radio", { name })).not.toBeChecked();
    // The level starts on Warning.
    expect(screen.getByRole("radio", { name: "Warning" })).toBeChecked();
    // Names who would read it, and who never will.
    expect(screen.getByText("Inzmam")).toBeInTheDocument();
    expect(screen.getByText("(cannot sign in, will not see it)").parentElement).toHaveTextContent("Zia");

    await user.click(screen.getByRole("radio", { name: "Danger" }));
    await user.click(screen.getByRole("radio", { name: /All, including outsourced workers/ }));
    await user.click(save);
    expect(raise).toHaveBeenCalledWith({ orderId: "o1", body: "New link", audience: "ALL", level: "DANGER", replacesAlertId: null });
  });

  it("disables the audience that already has an open alert", async () => {
    const user = userEvent.setup();
    render(<OrderAlertButton orderId="o1" alerts={[alert()]} canManage viewers={[]} />);
    await user.click(screen.getByRole("button", { name: /Alert/ }));
    expect(screen.getByRole("radio", { name: /All, including/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Internal only/ })).toBeEnabled();
  });

  it("keeps what was typed when the save is refused", async () => {
    raise.mockResolvedValueOnce({ ok: false, error: "This alert changed. Reload to see the latest." });
    const user = userEvent.setup();
    render(<OrderAlertBanner orderId="o1" alerts={[alert()]} canManage showAudience viewers={[]} />);
    await user.click(screen.getByRole("button", { name: "Update" }));
    const box = screen.getByRole("textbox", { name: "What needs attention?" });
    expect(box).toHaveValue("Use the new channel link");
    expect(screen.getByRole("radio", { name: /All, including/ })).toBeChecked();
    await user.type(box, " today");
    await user.click(screen.getByRole("button", { name: "Save update" }));

    expect(raise).toHaveBeenCalledWith({ orderId: "o1", body: "Use the new channel link today", audience: "ALL", level: "WARNING", replacesAlertId: "a1" });
    expect(await screen.findByRole("alert")).toHaveTextContent("This alert changed");
    expect(box).toHaveValue("Use the new channel link today");
  });
});

describe("the banner", () => {
  it("shows the team who can read it and lets them resolve it with a note", async () => {
    const user = userEvent.setup();
    render(<OrderAlertBanner orderId="o1" alerts={[alert({ id: "a2", audience: "INTERNAL", body: "Not paid" }), alert()]} canManage showAudience viewers={[]} />);
    const banner = within(screen.getByRole("region", { name: "Order alerts" }));
    expect(banner.getByText("Internal only")).toBeInTheDocument();
    expect(banner.getByText("All")).toBeInTheDocument();

    await user.click(banner.getAllByRole("button", { name: "Resolve" })[0]!);
    await user.type(screen.getByRole("textbox", { name: /What was done/ }), "Paid");
    await user.click(screen.getByRole("button", { name: "Mark resolved" }));
    expect(resolve).toHaveBeenCalledWith({ orderId: "o1", alertId: "a2", note: "Paid" });
  });

  it("gives a worker the text only: no names, labels or buttons", () => {
    render(<OrderAlertBanner orderId="o1" alerts={[alert({ createdByLabel: null })]} canManage={false} showAudience={false} viewers={[]} />);
    expect(screen.getByText("Use the new channel link")).toBeInTheDocument();
    expect(screen.queryByText("All")).not.toBeInTheDocument();
    expect(screen.queryByText(/Added by/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders nothing with no open alert", () => {
    const { container } = render(<OrderAlertBanner orderId="o1" alerts={[]} canManage showAudience viewers={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the list filter", () => {
  const pickers = { initialSearch: "", workers: [], outsourcedWorkers: [], services: [], categories: [] };
  // The desktop row comes after the phone's filter sheet, which has its own copy.
  const desktop = (name: string) => screen.getAllByRole("switch", { name }).at(-1)!;

  it("offers the switch to the team only, with nothing else until it is on", async () => {
    const user = userEvent.setup();
    search = "";
    const { unmount } = render(<OrderFilterBar {...pickers} />);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    unmount();

    render(<OrderFilterBar {...pickers} showAlerts />);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("group", { name: "Alert filters" })).not.toBeInTheDocument();
    await user.click(desktop("Open alerts only"));
    expect(replace).toHaveBeenLastCalledWith("/orders?alert=1", { scroll: false });
  });

  it("shows level and audience below once on, and clears them when switched off", async () => {
    const user = userEvent.setup();
    search = "alert=1&alertAudience=ALL";
    render(<OrderFilterBar {...pickers} showAlerts />);
    const below = within(screen.getAllByRole("group", { name: "Alert filters" }).at(-1)!);
    expect(below.getByRole("button", { name: "Workers too" })).toHaveAttribute("aria-pressed", "true");
    await user.click(below.getByRole("button", { name: "Danger" }));
    expect(replace).toHaveBeenLastCalledWith("/orders?alert=1&alertAudience=ALL&alertLevel=DANGER", { scroll: false });

    await user.click(desktop("Open alerts only"));
    expect(replace).toHaveBeenLastCalledWith("/orders", { scroll: false });
  });
});

describe("levels", () => {
  it("puts the most urgent alert first and names each level", () => {
    const info = alert({ id: "a1", audience: "INTERNAL", level: "INFO", body: "FYI" });
    const danger = alert({ id: "a2", level: "DANGER", body: "Stop" });
    render(<OrderAlertBanner orderId="o1" alerts={[info, danger]} canManage={false} showAudience viewers={[]} />);
    const text = screen.getByRole("region", { name: "Order alerts" }).textContent!;
    expect(text.indexOf("Danger")).toBeLessThan(text.indexOf("Info"));
    expect(text.indexOf("Stop")).toBeLessThan(text.indexOf("FYI"));
  });
});

describe("history", () => {
  it("lists past alerts with who closed them and the note", async () => {
    const user = userEvent.setup();
    const past = alert({ closedAt: new Date("2026-12-31T12:00:00Z"), closeReason: "RESOLVED", closedByLabel: "Ahmed", resolutionNote: "Link replaced" });
    render(<OrderAlertButton orderId="o1" alerts={[past]} canManage={false} viewers={[]} />);
    await user.click(screen.getByRole("button", { name: "Alert" }));
    expect(screen.getByText(/Resolved by Ahmed/)).toBeInTheDocument();
    expect(screen.getByText("Link replaced")).toBeInTheDocument();
    // Someone who may only read gets no form.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
