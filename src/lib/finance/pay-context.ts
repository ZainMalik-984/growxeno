import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { CreditSource, PayCandidate } from "./allocation";
import { payCandidates, unusedCredit } from "./settlement";

/** What the payment dialog shows about a worker before paying them (2026-12-28). */
export type PayContext = {
  /** Unused money per currency, oldest payment first. */
  credit: Record<string, CreditSource[]>;
  /** Unpaid tasks with pay: ready ones first, each oldest first. All currencies. */
  tasks: PayCandidate[];
  /** How the worker asked to be paid. */
  paymentDetails: string | null;
};

export async function getPayContext(outsourcedWorkerId: string): Promise<PayContext> {
  const [credit, tasks, worker] = await Promise.all([
    unusedCredit(prisma, outsourcedWorkerId),
    payCandidates(prisma, outsourcedWorkerId),
    prisma.outsourcedWorker.findUnique({ where: { id: outsourcedWorkerId }, select: { paymentDetails: true } }),
  ]);
  return { credit, tasks, paymentDetails: worker?.paymentDetails ?? null };
}

export async function paymentExists(requestId: string): Promise<boolean> {
  try {
    return (await prisma.workerPayment.count({ where: { requestId } })) > 0;
  } catch {
    // Unknown: say it exists, so its receipts are kept (a stray file is harmless).
    return true;
  }
}
