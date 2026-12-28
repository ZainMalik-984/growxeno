import "server-only";

import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import { ServiceRejection, type TransactionClient } from "@/lib/db/transaction";
import { serviceLabel } from "@/lib/services/label";
import { allocate, minorText, NEW_PAYMENT, toMinor, type Allocation, type CreditSource, type PayCandidate } from "./allocation";
import { workerPayStage } from "./worker-pay-stage";

/**
 * Which money is on which task (2026-12-28). Every write to
 * `worker_payment_allocations` goes through here, so the rules hold in one
 * place: a task's rows add up to its pay exactly or it has none, and whatever
 * comes off a task is credit again.
 *
 * Anything that changes a task's pay or worker takes the worker's lock FIRST
 * (before touching the task), the same order a payment uses.
 */

type Reader = Pick<TransactionClient, "workerPayment" | "orderItem">;

export const CHANGED = "Something changed since you opened this. Check what it will pay now, then save again.";

/** One payment at a time per worker. */
export async function lockWorker(tx: TransactionClient, outsourcedWorkerId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "outsourced_workers" WHERE "id" = ${outsourcedWorkerId}::uuid FOR UPDATE`;
}

/** Holds the worker's unpaid tasks still while a payment is being matched to them. */
export async function lockUnpaidItems(tx: TransactionClient, outsourcedWorkerId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "order_items" WHERE "outsourced_worker_id" = ${outsourcedWorkerId}::uuid AND "worker_paid_at" IS NULL FOR UPDATE`;
}

/** Each payment's unused money, per currency, oldest payment first. */
export async function unusedCredit(db: Reader, outsourcedWorkerId: string): Promise<Record<string, CreditSource[]>> {
  const payments = await db.workerPayment.findMany({
    where: { outsourcedWorkerId },
    select: { id: true, amount: true, currency: true, allocations: { select: { amount: true } } },
    orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const byCurrency: Record<string, CreditSource[]> = {};
  for (const payment of payments) {
    const applied = payment.allocations.reduce((sum, row) => sum + toMinor(row.amount.toString()), 0);
    const available = toMinor(payment.amount.toString()) - applied;
    if (available > 0) (byCurrency[payment.currency] ??= []).push({ paymentId: payment.id, available });
  }
  return byCurrency;
}

/** The worker's unpaid tasks that carry pay, in the order they are paid: ready ones first, each oldest first. */
export async function payCandidates(db: Reader, outsourcedWorkerId: string, currency?: string): Promise<PayCandidate[]> {
  const items = await db.orderItem.findMany({
    where: { outsourcedWorkerId, workerPaidAt: null, workerCost: { gt: 0 }, ...(currency ? { workerCostCurrency: currency } : {}) },
    select: {
      id: true,
      status: true,
      deliveryAcceptedAt: true,
      workerCost: true,
      workerCostCurrency: true,
      order: { select: { id: true, orderNumber: true } },
      service: { select: { name: true, category: { select: { name: true } } } },
    },
    orderBy: [{ finishedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
  });
  return items
    .map((item) => {
      const stage = workerPayStage(item.status, item.deliveryAcceptedAt !== null);
      return {
        itemId: item.id,
        orderId: item.order.id,
        orderNumber: item.order.orderNumber,
        serviceName: serviceLabel(item.service.name, item.service.category.name),
        price: toMinor(item.workerCost!.toString()),
        currency: item.workerCostCurrency,
        ready: stage === "earned",
        stage,
      };
    })
    .sort((a, b) => Number(b.ready) - Number(a.ready));
}

export async function writeAllocations(tx: TransactionClient, allocations: readonly Allocation[], newPaymentId?: string): Promise<void> {
  if (allocations.length === 0) return;
  await tx.workerPaymentAllocation.createMany({
    data: allocations.map((row) => ({
      paymentId: row.paymentId === NEW_PAYMENT ? newPaymentId! : row.paymentId,
      orderItemId: row.itemId,
      amount: minorText(row.amount),
    })),
  });
}

/** Stamps tasks as paid; rejects if any of them was paid meanwhile. */
export async function markPaid(tx: TransactionClient, actor: Actor, itemIds: readonly string[]): Promise<void> {
  if (itemIds.length === 0) return;
  const { count } = await tx.orderItem.updateMany({
    where: { id: { in: [...itemIds] }, workerPaidAt: null },
    data: { workerPaidAt: new Date(), workerPaidById: actor.user.id },
  });
  if (count !== itemIds.length) throw new ServiceRejection(CHANGED);
}

type Released = { outsourcedWorkerId: string | null; currency: string; amount: number; paymentIds: string[] };

/** The payment money on a task. Null when no payment is on it. */
async function moneyOn(tx: TransactionClient, itemId: string): Promise<Released | null> {
  const rows = await tx.workerPaymentAllocation.findMany({
    where: { orderItemId: itemId },
    select: { paymentId: true, amount: true, payment: { select: { outsourcedWorkerId: true, currency: true } } },
  });
  if (rows.length === 0) return null;
  return {
    outsourcedWorkerId: rows[0]!.payment.outsourcedWorkerId,
    currency: rows[0]!.payment.currency,
    amount: rows.reduce((sum, row) => sum + toMinor(row.amount.toString()), 0),
    paymentIds: rows.map((row) => row.paymentId),
  };
}

function auditMoney(tx: TransactionClient, actor: Actor, itemId: string, action: string, summary: string) {
  return recordAudit(tx, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action,
    entityType: "OrderItem",
    entityId: itemId,
    summary,
  });
}

/**
 * A task leaves its worker (reassigned, rejected) or is marked not paid: the
 * money on it goes back to that worker as credit. The caller clears the paid
 * flag. Returns what came off, in paisa.
 */
export async function releaseItem(tx: TransactionClient, actor: Actor, itemId: string): Promise<{ amount: number; currency: string } | null> {
  const released = await moneyOn(tx, itemId);
  if (!released) return null;
  await tx.workerPaymentAllocation.deleteMany({ where: { orderItemId: itemId } });
  await auditMoney(tx, actor, itemId, "worker_payment.released", `${minorText(released.amount)} ${released.currency} returned to the worker's credit`);
  return released;
}

/**
 * After a task's pay may have changed. Only tasks paid through payments are
 * touched: the old money comes off and the new pay is applied from the
 * worker's credit, the same payments first. If the credit no longer covers it,
 * the task is unpaid again and the money stays as credit.
 */
export async function resettleItem(tx: TransactionClient, actor: Actor, itemId: string): Promise<void> {
  const on = await moneyOn(tx, itemId);
  if (!on) return;
  const item = await tx.orderItem.findUnique({
    where: { id: itemId },
    select: { outsourcedWorkerId: true, workerCost: true, workerCostCurrency: true },
  });
  const price = item?.workerCost ? toMinor(item.workerCost.toString()) : 0;
  const workerId = on.outsourcedWorkerId;
  const sameWorker = item !== null && workerId !== null && item.outsourcedWorkerId === workerId;
  if (sameWorker && item.workerCostCurrency === on.currency && price === on.amount) return;

  await tx.workerPaymentAllocation.deleteMany({ where: { orderItemId: itemId } });
  let stillPaid = false;
  if (sameWorker && price > 0) {
    const sources = (await unusedCredit(tx, workerId))[item.workerCostCurrency] ?? [];
    const wasOn = (source: CreditSource) => Number(on.paymentIds.includes(source.paymentId));
    const plan = allocate([...sources].sort((a, b) => wasOn(b) - wasOn(a)), [{ itemId, price }]);
    stillPaid = plan.paid.length === 1;
    if (stillPaid) await writeAllocations(tx, plan.allocations);
  }
  if (!stillPaid) await tx.orderItem.update({ where: { id: itemId }, data: { workerPaidAt: null, workerPaidById: null } });

  await auditMoney(
    tx,
    actor,
    itemId,
    "worker_payment.resettled",
    `Pay changed: ${minorText(on.amount)} ${on.currency} was on the task; it is now ${stillPaid ? `paid at ${minorText(price)}` : "unpaid, and the money is credit again"}`,
  );
}
