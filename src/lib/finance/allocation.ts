import type { WorkerPayStage } from "./worker-pay-stage";

/**
 * Matching worker payments to tasks (2026-12-28, owner request). Pure, so the
 * payment dialog's preview and the server's save run the very same calculation.
 *
 * Money is counted in whole paisa/cents here, never in floating point. A task
 * is paid in full or not at all; money that can't pay a whole task stays on its
 * payment as the worker's credit.
 */
export const toMinor = (amount: string | number): number => Math.round(Number(amount) * 100);
export const fromMinor = (minor: number): number => minor / 100;
/** "1250.50" */
export const minorText = (minor: number): string => (minor / 100).toFixed(2);

/** A payment's money that isn't on any task yet. */
export type CreditSource = { paymentId: string; available: number };

/** An unpaid task that carries pay. */
export type PayCandidate = {
  itemId: string;
  orderId: string;
  orderNumber: number;
  serviceName: string;
  price: number;
  currency: string;
  /** Done and accepted, or closed with pay: what a lump sum pays, and what is owed. */
  ready: boolean;
  stage: WorkerPayStage;
};

export type Allocation = { paymentId: string; itemId: string; amount: number };

export type PaymentPlan = {
  allocations: Allocation[];
  /** Tasks this pays in full. */
  paid: string[];
  /** Tasks that were wanted but the money doesn't reach. */
  skipped: string[];
  /** Money left over afterwards: the worker's credit. */
  left: number;
};

export type PayMode = "lump" | "tasks";

/** The payment being recorded, before it has an id. */
export const NEW_PAYMENT = "new";

/**
 * Pays `targets` in order from `sources`, oldest money first. A task that
 * doesn't fit is skipped, so smaller ones after it can still be paid.
 */
export function allocate(sources: readonly CreditSource[], targets: readonly { itemId: string; price: number }[]): PaymentPlan {
  const pool = sources.map((source) => ({ ...source }));
  let left = pool.reduce((sum, source) => sum + source.available, 0);
  const plan: PaymentPlan = { allocations: [], paid: [], skipped: [], left: 0 };

  for (const target of targets) {
    if (target.price <= 0) continue;
    if (target.price > left) {
      plan.skipped.push(target.itemId);
      continue;
    }
    let need = target.price;
    for (const source of pool) {
      const take = Math.min(need, source.available);
      if (take <= 0) continue;
      plan.allocations.push({ paymentId: source.paymentId, itemId: target.itemId, amount: take });
      source.available -= take;
      need -= take;
      if (need === 0) break;
    }
    left -= target.price;
    plan.paid.push(target.itemId);
  }

  plan.left = left;
  return plan;
}

/**
 * What recording `amount` would do. Earlier credit is used before the new
 * money. A lump sum pays the ready tasks, oldest first; picking tasks pays
 * exactly the chosen ones. `amount` 0 means "use the credit only".
 */
export function planPayment(input: {
  credit: readonly CreditSource[];
  amount: number;
  /** In paying order: ready tasks first, each group oldest first. */
  candidates: readonly { itemId: string; price: number; ready: boolean }[];
  mode: PayMode;
  selected?: ReadonlySet<string>;
}): PaymentPlan {
  const targets = input.candidates.filter((task) => (input.mode === "lump" ? task.ready : (input.selected?.has(task.itemId) ?? false)));
  const sources = input.amount > 0 ? [...input.credit, { paymentId: NEW_PAYMENT, available: input.amount }] : input.credit;
  return allocate(sources, targets);
}
