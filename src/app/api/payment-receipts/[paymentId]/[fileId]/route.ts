import { getCurrentActor } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { receiptId } from "@/lib/finance/receipt-rules";
import { downloadReceipt } from "@/lib/finance/receipts";

/**
 * One receipt screenshot of a worker payment (2026-12-28). The file lives in a
 * private bucket; this checks the signed-in person may see it (the team with
 * payment access, or the outsourced worker who was paid), then streams it from
 * this app's own origin.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: RouteContext<"/api/payment-receipts/[paymentId]/[fileId]">): Promise<Response> {
  const { paymentId, fileId } = await params;
  if (!UUID.test(paymentId) || !UUID.test(fileId)) return new Response("Not found", { status: 404 });

  const actor = await getCurrentActor();
  if (!actor) return new Response("Unauthorized", { status: 401 });
  const payment = await prisma.workerPayment.findUnique({ where: { id: paymentId }, select: { outsourcedWorkerId: true, receiptPaths: true } });
  const own = actor.outsourcedWorkerId !== null && payment?.outsourcedWorkerId === actor.outsourcedWorkerId;
  // The same answer as for a missing file, so it never confirms one exists.
  if (!own && !actor.permissions.has("finance.worker_payments.view")) return new Response("Not found", { status: 404 });

  const path = payment?.receiptPaths.find((stored) => receiptId(stored) === fileId);
  const image = path ? await downloadReceipt(path) : null;
  if (!image) return new Response("Not found", { status: 404 });

  return new Response(image, {
    headers: {
      "Content-Type": "image/webp",
      // Private to this browser; a file's content never changes.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
