import "server-only";

import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import { runTransaction, ServiceRejection, type ServiceResult, type TransactionClient } from "@/lib/db/transaction";
import { minorText, planPayment, toMinor, type PayCandidate, type PayMode, type PaymentPlan } from "./allocation";
import { MAX_RECEIPTS, receiptId } from "./receipt-rules";
import { CHANGED, lockUnpaidItems, lockWorker, markPaid, payCandidates, unusedCredit, writeAllocations } from "./settlement";

/**
 * Worker payment writes (specification Section 58; receipts, tasks and credit
 * 2026-12-28). A payment to an outsourced worker pays tasks as it is recorded;
 * a payment to internal staff is only a record, as they have no priced tasks.
 */

export type PaymentFields = {
  workerId?: string | null;
  outsourcedWorkerId?: string | null;
  amount: string;
  currency: string;
  paymentDate: Date;
  reference?: string;
  notes?: string;
};

/** What the dialog showed it would do; the save is refused if that is no longer true. */
export type Expected = { paid: string[]; left: number };

export type TaskChoice = { mode: PayMode; taskIds: string[]; expected: Expected | null };

export type NewPayment = PaymentFields & TaskChoice & { requestId: string; receiptPaths: string[] };

function validateWorkerXor(input: PaymentFields): string | undefined {
  const workerId = input.workerId || null;
  const outsourcedWorkerId = input.outsourcedWorkerId || null;
  if (!workerId && !outsourcedWorkerId) return "Choose a worker to pay.";
  if (workerId && outsourcedWorkerId) return "A payment can go to an internal worker or an outsourced worker, not both.";
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const tasks = (count: number) => `${count} task${count === 1 ? "" : "s"}`;

async function matchTasks(
  tx: TransactionClient,
  outsourcedWorkerId: string,
  currency: string,
  amount: number,
  choice: TaskChoice,
): Promise<{ plan: PaymentPlan; candidates: PayCandidate[] }> {
  await lockUnpaidItems(tx, outsourcedWorkerId);
  const credit = (await unusedCredit(tx, outsourcedWorkerId))[currency] ?? [];
  const candidates = await payCandidates(tx, outsourcedWorkerId, currency);
  const selected = new Set(choice.taskIds);
  const plan = planPayment({ credit, amount, candidates, mode: choice.mode, selected });

  if (choice.mode === "tasks") {
    if (selected.size === 0) throw new ServiceRejection("Pick at least one task.");
    const known = new Set(candidates.map((task) => task.itemId));
    if ([...selected].some((id) => !known.has(id))) throw new ServiceRejection(CHANGED);
    if (plan.skipped.length > 0) throw new ServiceRejection("The money doesn't cover every task you picked.");
  }
  const { expected } = choice;
  if (expected && (expected.left !== plan.left || [...expected.paid].sort().join() !== [...plan.paid].sort().join())) {
    throw new ServiceRejection(CHANGED);
  }
  return { plan, candidates };
}

/** Puts the money on the tasks, marks them paid and notes it on each order. */
async function applyPlan(
  tx: TransactionClient,
  actor: Actor,
  plan: PaymentPlan,
  candidates: readonly PayCandidate[],
  workerName: string,
  newPaymentId?: string,
): Promise<void> {
  await writeAllocations(tx, plan.allocations, newPaymentId);
  await markPaid(tx, actor, plan.paid);
  const paid = new Set(plan.paid);
  const rows = candidates.filter((task) => paid.has(task.itemId));
  if (rows.length === 0) return;
  // No amounts here: an order's activity is visible to the workers on it.
  await tx.orderActivity.createMany({
    data: rows.map((task) => ({
      orderId: task.orderId,
      actorId: actor.user.id,
      actorLabel: actor.user.fullName,
      action: "order_item.worker_paid",
      summary: `Paid "${task.serviceName}" on order #${task.orderNumber} to ${workerName}`,
    })),
  });
}

/** The body of `createWorkerPayment`, for a caller that already has a transaction. */
export async function recordPayment(tx: TransactionClient, actor: Actor, input: NewPayment) {
  const problem = validateWorkerXor(input);
  if (problem) throw new ServiceRejection(problem);
  const amount = toMinor(input.amount);
  if (!(amount > 0)) throw new ServiceRejection("Enter an amount above zero.");
  const outsourcedWorkerId = input.outsourcedWorkerId || null;
  if (outsourcedWorkerId) await lockWorker(tx, outsourcedWorkerId);

  // The same submission arriving twice records one payment.
  const sent = await tx.workerPayment.findUnique({ where: { requestId: input.requestId }, select: { id: true } });
  if (sent) return { id: sent.id, paid: 0, left: 0, duplicate: true };

  const matched = outsourcedWorkerId ? await matchTasks(tx, outsourcedWorkerId, input.currency, amount, input) : null;

  const payment = await tx.workerPayment.create({
    data: {
      workerId: input.workerId || null,
      outsourcedWorkerId,
      amount: input.amount,
      currency: input.currency,
      paymentDate: input.paymentDate,
      reference: input.reference?.trim() || null,
      notes: input.notes?.trim() || null,
      receiptPaths: input.receiptPaths,
      requestId: input.requestId,
      createdById: actor.user.id,
    },
    select: { id: true, worker: { select: { fullName: true } }, outsourcedWorker: { select: { name: true } } },
  });
  const workerName = payment.worker?.fullName ?? payment.outsourcedWorker?.name ?? "a worker";

  if (matched) await applyPlan(tx, actor, matched.plan, matched.candidates, workerName, payment.id);
  const paid = matched?.plan.paid.length ?? 0;
  const left = matched?.plan.left ?? 0;

  await recordAudit(tx, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "worker_payment.created",
    entityType: "WorkerPayment",
    entityId: payment.id,
    summary: `Paid ${workerName} ${input.amount} ${input.currency}${matched ? `: ${tasks(paid)} paid, ${minorText(left)} credit` : ""}`,
    newValue: {
      workerId: input.workerId || null,
      outsourcedWorkerId,
      amount: input.amount,
      currency: input.currency,
      paymentDate: day(input.paymentDate),
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      receipts: input.receiptPaths.length,
      paidItems: matched?.plan.paid ?? [],
    },
  });

  return { id: payment.id, paid, left, duplicate: false };
}

export function createWorkerPayment(actor: Actor, input: NewPayment) {
  return runTransaction((tx) => recordPayment(tx, actor, input));
}

/** Pays tasks from credit already held, with no new money. */
export async function applyCredit(
  tx: TransactionClient,
  actor: Actor,
  input: TaskChoice & { outsourcedWorkerId: string; currency: string },
) {
  await lockWorker(tx, input.outsourcedWorkerId);
  const worker = await tx.outsourcedWorker.findUnique({ where: { id: input.outsourcedWorkerId }, select: { name: true } });
  if (!worker) throw new ServiceRejection("That worker no longer exists.");
  const { plan, candidates } = await matchTasks(tx, input.outsourcedWorkerId, input.currency, 0, input);
  if (plan.paid.length === 0) throw new ServiceRejection("The credit doesn't cover a task.");

  await applyPlan(tx, actor, plan, candidates, worker.name);
  await recordAudit(tx, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "worker_payment.credit_used",
    entityType: "OutsourcedWorker",
    entityId: input.outsourcedWorkerId,
    summary: `Used ${worker.name}'s credit: ${tasks(plan.paid.length)} paid, ${minorText(plan.left)} ${input.currency} left`,
    newValue: { paidItems: plan.paid, currency: input.currency },
  });
  return { paid: plan.paid.length, left: plan.left };
}

export function applyWorkerCredit(actor: Actor, input: Parameters<typeof applyCredit>[2]) {
  return runTransaction((tx) => applyCredit(tx, actor, input));
}

export type PaymentChange = PaymentFields & { id: string; addReceiptPaths: string[]; removeReceiptIds: string[] };

/** The body of `updateWorkerPayment`. Returns the stored files the payment no longer points at. */
export async function changePayment(tx: TransactionClient, actor: Actor, input: PaymentChange) {
  const problem = validateWorkerXor(input);
  if (problem) throw new ServiceRejection(problem);

  const owner = await tx.workerPayment.findUnique({ where: { id: input.id }, select: { outsourcedWorkerId: true } });
  if (!owner) throw new ServiceRejection("That payment no longer exists.");
  if (owner.outsourcedWorkerId) await lockWorker(tx, owner.outsourcedWorkerId);

  const existing = await tx.workerPayment.findUnique({
    where: { id: input.id },
    select: {
      workerId: true,
      outsourcedWorkerId: true,
      amount: true,
      currency: true,
      paymentDate: true,
      reference: true,
      notes: true,
      receiptPaths: true,
      allocations: { select: { amount: true } },
      worker: { select: { fullName: true } },
      outsourcedWorker: { select: { name: true } },
    },
  });
  if (!existing) throw new ServiceRejection("That payment no longer exists.");

  const amount = toMinor(input.amount);
  if (!(amount > 0)) throw new ServiceRejection("Enter an amount above zero.");
  const applied = existing.allocations.reduce((sum, row) => sum + toMinor(row.amount.toString()), 0);
  if (applied > 0) {
    const moved =
      (input.workerId || null) !== existing.workerId ||
      (input.outsourcedWorkerId || null) !== existing.outsourcedWorkerId ||
      input.currency !== existing.currency;
    if (moved) {
      throw new ServiceRejection("This payment has paid tasks, so its worker and currency can't change. Delete it and record it again.");
    }
    if (amount < applied) {
      throw new ServiceRejection(`${minorText(applied)} ${existing.currency} of this payment is on paid tasks. The amount can't go below that.`);
    }
  }

  const removedPaths = existing.receiptPaths.filter((path) => input.removeReceiptIds.includes(receiptId(path)));
  const receiptPaths = [...existing.receiptPaths.filter((path) => !removedPaths.includes(path)), ...input.addReceiptPaths];
  if (receiptPaths.length > MAX_RECEIPTS) throw new ServiceRejection(`A payment holds up to ${MAX_RECEIPTS} receipt images.`);

  await tx.workerPayment.update({
    where: { id: input.id },
    data: {
      workerId: input.workerId || null,
      outsourcedWorkerId: input.outsourcedWorkerId || null,
      amount: input.amount,
      currency: input.currency,
      paymentDate: input.paymentDate,
      reference: input.reference?.trim() || null,
      notes: input.notes?.trim() || null,
      receiptPaths,
    },
  });

  const workerName = existing.worker?.fullName ?? existing.outsourcedWorker?.name ?? "a worker";
  await recordAudit(tx, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "worker_payment.updated",
    entityType: "WorkerPayment",
    entityId: input.id,
    summary: `Updated a payment to ${workerName}`,
    previousValue: {
      amount: existing.amount.toString(),
      currency: existing.currency,
      paymentDate: day(existing.paymentDate),
      reference: existing.reference,
      notes: existing.notes,
      receipts: existing.receiptPaths.length,
    },
    newValue: {
      amount: input.amount,
      currency: input.currency,
      paymentDate: day(input.paymentDate),
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      receipts: receiptPaths.length,
    },
  });

  return { outsourcedWorkerId: input.outsourcedWorkerId || null, removedPaths };
}

export function updateWorkerPayment(actor: Actor, input: PaymentChange) {
  return runTransaction((tx) => changePayment(tx, actor, input));
}

/**
 * The body of `deleteWorkerPayment`. Every task the payment had money on is
 * unpaid again, including any other payment's share of it, which becomes credit.
 */
export async function removePayment(tx: TransactionClient, actor: Actor, id: string) {
  const owner = await tx.workerPayment.findUnique({ where: { id }, select: { outsourcedWorkerId: true } });
  if (!owner) throw new ServiceRejection("That payment no longer exists.");
  if (owner.outsourcedWorkerId) await lockWorker(tx, owner.outsourcedWorkerId);

  const existing = await tx.workerPayment.findUnique({
    where: { id },
    select: {
      outsourcedWorkerId: true,
      amount: true,
      currency: true,
      receiptPaths: true,
      allocations: { select: { orderItemId: true } },
      worker: { select: { fullName: true } },
      outsourcedWorker: { select: { name: true } },
    },
  });
  if (!existing) throw new ServiceRejection("That payment no longer exists.");

  const itemIds = [...new Set(existing.allocations.map((row) => row.orderItemId))];
  if (itemIds.length > 0) {
    await tx.workerPaymentAllocation.deleteMany({ where: { orderItemId: { in: itemIds } } });
    await tx.orderItem.updateMany({ where: { id: { in: itemIds } }, data: { workerPaidAt: null, workerPaidById: null } });
  }
  await tx.workerPayment.delete({ where: { id } });

  const workerName = existing.worker?.fullName ?? existing.outsourcedWorker?.name ?? "a worker";
  await recordAudit(tx, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "worker_payment.deleted",
    entityType: "WorkerPayment",
    entityId: id,
    summary: `Deleted a ${existing.amount.toString()} ${existing.currency} payment to ${workerName}${itemIds.length ? `; ${tasks(itemIds.length)} unpaid again` : ""}`,
    previousValue: { paidItems: itemIds },
  });

  return { outsourcedWorkerId: existing.outsourcedWorkerId, removedPaths: existing.receiptPaths, unpaid: itemIds.length };
}

export function deleteWorkerPayment(actor: Actor, id: string): Promise<ServiceResult<Awaited<ReturnType<typeof removePayment>>>> {
  return runTransaction((tx) => removePayment(tx, actor, id));
}
