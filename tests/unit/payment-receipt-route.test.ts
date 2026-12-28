import { beforeEach, describe, expect, it, vi } from "vitest";

/** Who may open a payment's receipt screenshot (2026-12-28). */

vi.mock("server-only", () => ({}));

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const FILE = "22222222-2222-4222-8222-222222222222";

let actor: { outsourcedWorkerId: string | null; permissions: Set<string> } | null;
let payment: { outsourcedWorkerId: string | null; receiptPaths: string[] } | null;
const download = vi.fn(async () => new Blob(["image"]));

vi.mock("@/lib/auth/session", () => ({ getCurrentActor: async () => actor }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { workerPayment: { findUnique: async () => payment } } }));
vi.mock("@/lib/finance/receipts", () => ({ downloadReceipt: download }));

const { GET } = await import("@/app/api/payment-receipts/[paymentId]/[fileId]/route");

const open = () => GET(new Request("http://app.test"), { params: Promise.resolve({ paymentId: PAYMENT, fileId: FILE }) });
const worker = (id: string) => ({ outsourcedWorkerId: id, permissions: new Set(["orders.view"]) });

describe("payment receipt", () => {
  beforeEach(() => {
    download.mockClear();
    payment = { outsourcedWorkerId: "w1", receiptPaths: [`folder/${FILE}.webp`] };
  });

  it("opens for the worker who was paid", async () => {
    actor = worker("w1");
    expect((await open()).status).toBe(200);
  });

  it("is not there for another worker", async () => {
    actor = worker("w2");
    expect((await open()).status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("is not there for someone with neither a worker record nor payment access, staff payments included", async () => {
    actor = { outsourcedWorkerId: null, permissions: new Set(["orders.view"]) };
    payment = { outsourcedWorkerId: null, receiptPaths: [`folder/${FILE}.webp`] };
    expect((await open()).status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("opens for the team with payment access, and not for someone signed out", async () => {
    actor = { outsourcedWorkerId: null, permissions: new Set(["finance.worker_payments.view"]) };
    expect((await open()).status).toBe(200);
    actor = null;
    expect((await open()).status).toBe(401);
  });
});
