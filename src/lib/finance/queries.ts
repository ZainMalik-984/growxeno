import "server-only";
import { workerPayStage, type WorkerPayStage } from "./worker-pay-stage";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { serviceLabel } from "@/lib/services/label";
import { fromMinor, toMinor } from "./allocation";
import { roundMoney, sumByCurrency } from "./money";
import { receiptId } from "./receipt-rules";

/**
 * Read queries for Finance (specification Sections 48, 56-61).
 *
 * The financial-truth principle (Section 57/61): nothing here reads a stored
 * "balance"/"outstanding" field, because none exists. Every summary is
 * computed fresh from `Order`/`OrderItem`/`WorkerPayment` —
 * "totals derived from transaction history," per the specification, never a
 * second number that could disagree with it. Buyer (and BuyerPayment with it)
 * was removed entirely post-Phase-10 (2026-09-27, owner-directed) — revenue
 * has always read `Order.totalAmount`/`deliveredAt` directly and never
 * depended on it.
 *
 * Revenue recognition (D4): an order counts once `status` is DELIVERED or
 * COMPLETED (DELIVERED is the recognition point; COMPLETED necessarily
 * passed through it) and `refunded` is false.
 *
 * Worker earning (D5): an Order Item's `workerCost` counts once its status
 * is COMPLETED or CANCELLED — a cancelled item with no work done simply has
 * `workerCost` left at 0/null and contributes nothing; one with partial work
 * has whatever the admin adjusted it to. Only OUTSOURCED-worker items
 * represent a real cash cost (internal staff are salaried, not paid
 * per-item — see `prisma/schema/catalog.prisma`'s header comment).
 */

// Delivered and Finalized (2026-11-03 rework). "Refunded / Cancelled" is
// its own status now, so it falls out of revenue by status alone; the old
// `refunded` flag is still honoured for rows that carry it.
// An order in revision was delivered before (deliveredAt is set) and still counts (2026-11-13).
const REVENUE_RECOGNIZED_STATUSES = ["DELIVERED", "FINALIZED", "IN_REVISION"] as const;
const EARNED_ITEM_STATUSES = ["DONE", "CANCELLED"] as const;

export const FINANCE_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

// ---------------------------------------------------------------------------
// Expense categories
// ---------------------------------------------------------------------------

export type ExpenseCategoryRow = { id: string; name: string; slug: string; isActive: boolean; expenseCount: number };

export async function listExpenseCategories(includeInactive = false): Promise<ExpenseCategoryRow[]> {
  const rows = await prisma.expenseCategory.findMany({
    where: includeInactive ? {} : { isActive: true },
    select: { id: true, name: true, slug: true, isActive: true, _count: { select: { expenses: true } } },
    orderBy: { name: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    isActive: row.isActive,
    expenseCount: row._count.expenses,
  }));
}

export async function listAssignableExpenseCategories(): Promise<Array<{ id: string; name: string }>> {
  return prisma.expenseCategory.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export type ExpenseRow = {
  id: string;
  amount: string;
  currency: string;
  categoryId: string;
  categoryName: string;
  date: Date;
  description: string | null;
  orderId: string | null;
  orderNumber: number | null;
  paidByName: string | null;
  notes: string | null;
  createdByName: string;
};

export type ExpenseListFilters = {
  page?: number;
  pageSize?: number;
  categoryId?: string;
  orderId?: string;
  dateFrom?: Date;
  dateTo?: Date;
};

export type ExpenseListResult = {
  rows: ExpenseRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

function expenseSelect() {
  return {
    id: true,
    amount: true,
    currency: true,
    categoryId: true,
    category: { select: { name: true } },
    date: true,
    description: true,
    orderId: true,
    order: { select: { orderNumber: true } },
    paidBy: { select: { fullName: true } },
    notes: true,
    createdBy: { select: { fullName: true } },
  } as const;
}

function mapExpense(row: {
  id: string;
  amount: Prisma.Decimal;
  currency: string;
  categoryId: string;
  category: { name: string };
  date: Date;
  description: string | null;
  orderId: string | null;
  order: { orderNumber: number } | null;
  paidBy: { fullName: string } | null;
  notes: string | null;
  createdBy: { fullName: string };
}): ExpenseRow {
  return {
    id: row.id,
    amount: row.amount.toString(),
    currency: row.currency,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    date: row.date,
    description: row.description,
    orderId: row.orderId,
    orderNumber: row.order?.orderNumber ?? null,
    paidByName: row.paidBy?.fullName ?? null,
    notes: row.notes,
    createdByName: row.createdBy.fullName,
  };
}

export async function listExpenses(filters: ExpenseListFilters): Promise<ExpenseListResult> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(filters.pageSize ?? FINANCE_PAGE_SIZE)));

  const where: Prisma.ExpenseWhereInput = {
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.orderId ? { orderId: filters.orderId } : {}),
    ...(filters.dateFrom || filters.dateTo
      ? { date: { ...(filters.dateFrom ? { gte: filters.dateFrom } : {}), ...(filters.dateTo ? { lte: filters.dateTo } : {}) } }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      select: expenseSelect(),
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    rows: rows.map(mapExpense),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getExpense(id: string): Promise<ExpenseRow | null> {
  const row = await prisma.expense.findUnique({ where: { id }, select: expenseSelect() });
  return row ? mapExpense(row) : null;
}

/** Every expense tied to one order — for that order's cost breakdown. */
export async function listExpensesForOrder(orderId: string): Promise<ExpenseRow[]> {
  const rows = await prisma.expense.findMany({
    where: { orderId },
    select: expenseSelect(),
    orderBy: { date: "asc" },
  });
  return rows.map(mapExpense);
}

// ---------------------------------------------------------------------------
// Worker payments
// ---------------------------------------------------------------------------

export type WorkerPaymentRow = {
  id: string;
  workerId: string | null;
  outsourcedWorkerId: string | null;
  workerName: string;
  amount: string;
  currency: string;
  paymentDate: Date;
  reference: string | null;
  notes: string | null;
  createdByName: string;
  /** Receipt images, fetched through /api/payment-receipts/{id}/{receiptId}. */
  receiptIds: string[];
  /** The tasks this payment's money is on. */
  tasks: PaymentTaskRow[];
  /** Money on tasks, and what is left as the worker's credit. */
  applied: number;
  unused: number;
};

export type PaymentTaskRow = {
  itemId: string;
  orderId: string;
  orderNumber: number;
  serviceName: string;
  /** What this payment put on it (a task can be covered by two). */
  amount: number;
};

export type WorkerPaymentListFilters = {
  page?: number;
  pageSize?: number;
  workerId?: string;
  outsourcedWorkerId?: string;
  dateFrom?: Date;
  dateTo?: Date;
};

function workerPaymentSelect() {
  return {
    id: true,
    workerId: true,
    outsourcedWorkerId: true,
    worker: { select: { fullName: true } },
    outsourcedWorker: { select: { name: true } },
    amount: true,
    currency: true,
    paymentDate: true,
    reference: true,
    notes: true,
    createdBy: { select: { fullName: true } },
    receiptPaths: true,
    allocations: {
      select: {
        amount: true,
        orderItem: {
          select: {
            id: true,
            order: { select: { id: true, orderNumber: true } },
            service: { select: { name: true, category: { select: { name: true } } } },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    },
  } satisfies Prisma.WorkerPaymentSelect;
}

function mapWorkerPayment(row: Prisma.WorkerPaymentGetPayload<{ select: ReturnType<typeof workerPaymentSelect> }>): WorkerPaymentRow {
  const applied = row.allocations.reduce((sum, allocation) => sum + toMinor(allocation.amount.toString()), 0);
  return {
    id: row.id,
    workerId: row.workerId,
    outsourcedWorkerId: row.outsourcedWorkerId,
    workerName: row.worker?.fullName ?? row.outsourcedWorker?.name ?? "—",
    amount: row.amount.toString(),
    currency: row.currency,
    paymentDate: row.paymentDate,
    reference: row.reference,
    notes: row.notes,
    createdByName: row.createdBy.fullName,
    receiptIds: row.receiptPaths.map(receiptId),
    tasks: row.allocations.map(({ amount, orderItem }) => ({
      itemId: orderItem.id,
      orderId: orderItem.order.id,
      orderNumber: orderItem.order.orderNumber,
      serviceName: serviceLabel(orderItem.service.name, orderItem.service.category.name),
      amount: Number(amount),
    })),
    applied: fromMinor(applied),
    // Internal staff have no priced tasks, so their payments carry no credit.
    unused: row.outsourcedWorkerId ? fromMinor(Math.max(0, toMinor(row.amount.toString()) - applied)) : 0,
  };
}

export async function listWorkerPayments(filters: WorkerPaymentListFilters): Promise<{
  rows: WorkerPaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(filters.pageSize ?? FINANCE_PAGE_SIZE)));

  const where: Prisma.WorkerPaymentWhereInput = {
    ...(filters.workerId ? { workerId: filters.workerId } : {}),
    ...(filters.outsourcedWorkerId ? { outsourcedWorkerId: filters.outsourcedWorkerId } : {}),
    ...(filters.dateFrom || filters.dateTo
      ? {
          paymentDate: {
            ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
            ...(filters.dateTo ? { lte: filters.dateTo } : {}),
          },
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.workerPayment.count({ where }),
    prisma.workerPayment.findMany({
      where,
      select: workerPaymentSelect(),
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    rows: rows.map(mapWorkerPayment),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getWorkerPayment(id: string): Promise<WorkerPaymentRow | null> {
  const row = await prisma.workerPayment.findUnique({ where: { id }, select: workerPaymentSelect() });
  return row ? mapWorkerPayment(row) : null;
}

/**
 * A worker's money (specification Section 58's "Worker summary"; credit
 * 2026-12-28). `workerId` XOR `outsourcedWorkerId` — same shape as everywhere
 * else this pair appears. Every figure is per currency and computed live.
 */
export type WorkerEarnings = {
  /** Earned and not yet paid: done items whose delivery the team accepted, and items closed with pay. */
  earnedByCurrency: Record<string, number>;
  /** Money paid to them that isn't on a task yet. */
  creditByCurrency: Record<string, number>;
  /** Earned not yet paid, minus credit: what to pay now. Below zero means they hold that much credit. */
  outstandingByCurrency: Record<string, number>;
  /** Every payment, plus tasks marked paid without one. */
  paidByCurrency: Record<string, number>;
  /** The part of `paidByCurrency` that no payment covers. */
  paidOutsideByCurrency: Record<string, number>;
  /** Marked done by the worker, waiting for the team to accept the delivery. */
  awaitingByCurrency: Record<string, number>;
  /** Not marked done yet: assigned, being worked on, or a refill. */
  inProgressByCurrency: Record<string, number>;
};

export async function getWorkerEarnings(worker: { workerId?: string; outsourcedWorkerId?: string }): Promise<WorkerEarnings> {
  const itemWhere: Prisma.OrderItemWhereInput = worker.workerId
    ? { workerId: worker.workerId }
    : { outsourcedWorkerId: worker.outsourcedWorkerId };
  const paymentWhere: Prisma.WorkerPaymentWhereInput = worker.workerId
    ? { workerId: worker.workerId }
    : { outsourcedWorkerId: worker.outsourcedWorkerId };

  const [items, payments, outside] = await Promise.all([
    prisma.orderItem.findMany({
      where: { ...itemWhere, workerCost: { not: null }, workerPaidAt: null },
      select: { workerCost: true, workerCostCurrency: true, status: true, deliveryAcceptedAt: true },
    }),
    prisma.workerPayment.findMany({ where: paymentWhere, select: { amount: true, currency: true, allocations: { select: { amount: true } } } }),
    // Marked as paid on the order with no payment behind it (2026-11-18).
    prisma.orderItem.findMany({
      where: { ...itemWhere, workerCost: { not: null }, workerPaidAt: { not: null }, paymentAllocations: { none: {} } },
      select: { workerCost: true, workerCostCurrency: true },
    }),
  ]);

  // Owner's rule (2026-11-12): pay counts once the team confirms, not when the worker marks it done.
  const share = (stage: WorkerPayStage) =>
    sumByCurrency(
      items
        .filter((item) => workerPayStage(item.status, item.deliveryAcceptedAt !== null) === stage)
        .map((item) => ({ amount: Number(item.workerCost), currency: item.workerCostCurrency })),
    );
  const earnedByCurrency = share("earned");
  const awaitingByCurrency = share("awaiting");
  const inProgressByCurrency = share("inProgress");

  const creditByCurrency: Record<string, number> = {};
  if (worker.outsourcedWorkerId) {
    for (const payment of payments) {
      const applied = payment.allocations.reduce((sum, allocation) => sum + toMinor(allocation.amount.toString()), 0);
      const unused = fromMinor(toMinor(payment.amount.toString()) - applied);
      if (unused !== 0) creditByCurrency[payment.currency] = roundMoney((creditByCurrency[payment.currency] ?? 0) + unused);
    }
  }
  const outsideAmounts = outside.map((item) => ({ amount: Number(item.workerCost), currency: item.workerCostCurrency }));
  const paidOutsideByCurrency = sumByCurrency(outsideAmounts);
  const paidByCurrency = sumByCurrency([...payments.map((payment) => ({ amount: Number(payment.amount), currency: payment.currency })), ...outsideAmounts]);

  const outstandingByCurrency: Record<string, number> = {};
  for (const currency of new Set([...Object.keys(earnedByCurrency), ...Object.keys(creditByCurrency)])) {
    outstandingByCurrency[currency] = roundMoney((earnedByCurrency[currency] ?? 0) - (creditByCurrency[currency] ?? 0));
  }

  return {
    earnedByCurrency,
    creditByCurrency,
    outstandingByCurrency,
    paidByCurrency,
    paidOutsideByCurrency,
    awaitingByCurrency,
    inProgressByCurrency,
  };
}

/**
 * Staff who can be paid from the finance page. A login that belongs to an
 * outsourced worker is left out: they are paid as the worker, or the money
 * would never reach their tasks.
 */
export function listPayableStaff(): Promise<{ id: string; fullName: string }[]> {
  return prisma.user.findMany({
    where: { isActive: true, outsourcedWorkerProfile: { is: null } },
    select: { id: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
}

/**
 * Who the finance page can pay: active outsourced workers, and deactivated
 * ones who are still owed money or hold credit.
 */
export function listPayableWorkers(): Promise<{ id: string; name: string; isActive: boolean }[]> {
  return prisma.outsourcedWorker.findMany({
    where: { OR: [{ isActive: true }, { orderItems: { some: { workerPaidAt: null, workerCost: { gt: 0 } } } }, { payments: { some: {} } }] },
    select: { id: true, name: true, isActive: true },
    orderBy: { name: "asc" },
  });
}

/**
 * Tasks whose payment money no longer matches them. Every write keeps them in
 * step (settlement.ts), so anything listed here needs a look.
 */
export async function listPaymentMismatches(outsourcedWorkerId: string): Promise<{ itemId: string; orderId: string; orderNumber: number }[]> {
  const items = await prisma.orderItem.findMany({
    where: { paymentAllocations: { some: { payment: { outsourcedWorkerId } } } },
    select: {
      id: true,
      outsourcedWorkerId: true,
      workerCost: true,
      workerCostCurrency: true,
      workerPaidAt: true,
      order: { select: { id: true, orderNumber: true } },
      paymentAllocations: { select: { amount: true, payment: { select: { outsourcedWorkerId: true, currency: true } } } },
    },
  });
  return items
    .filter((item) => {
      const applied = item.paymentAllocations.reduce((sum, allocation) => sum + toMinor(allocation.amount.toString()), 0);
      return (
        !item.workerPaidAt ||
        applied !== toMinor(item.workerCost?.toString() ?? 0) ||
        item.paymentAllocations.some(
          (allocation) => allocation.payment.outsourcedWorkerId !== item.outsourcedWorkerId || allocation.payment.currency !== item.workerCostCurrency,
        )
      );
    })
    .map((item) => ({ itemId: item.id, orderId: item.order.id, orderNumber: item.order.orderNumber }));
}

export type WorkerPayItemRow = {
  id: string;
  orderId: string;
  orderNumber: number;
  serviceName: string;
  amount: number;
  currency: string;
  stage: WorkerPayStage;
  paidAt: Date | null;
  /** Dates of the payments that covered it; empty means marked paid outside payments. */
  paidWith: Date[];
};

export type WorkerPayItems = {
  /** Not marked as paid. `rows` holds the newest; `total` counts them all. */
  unpaid: { rows: WorkerPayItemRow[]; total: number };
  /** Marked as paid on the order. These are outside the earnings and the balance above. */
  paid: { rows: WorkerPayItemRow[]; total: number; byCurrency: Record<string, number> };
};

/** An outsourced worker's tasks that carry pay, split by whether that pay is marked as paid. */
export async function listWorkerPayItems(outsourcedWorkerId: string): Promise<WorkerPayItems> {
  const withPay = { outsourcedWorkerId, workerCost: { gt: 0 } } satisfies Prisma.OrderItemWhereInput;
  const unpaidWhere = { ...withPay, workerPaidAt: null } satisfies Prisma.OrderItemWhereInput;
  const paidWhere = { ...withPay, workerPaidAt: { not: null } } satisfies Prisma.OrderItemWhereInput;
  const select = {
    id: true,
    status: true,
    deliveryAcceptedAt: true,
    workerCost: true,
    workerCostCurrency: true,
    workerPaidAt: true,
    order: { select: { id: true, orderNumber: true } },
    service: { select: { name: true, category: { select: { name: true } } } },
    paymentAllocations: { select: { payment: { select: { paymentDate: true } } }, orderBy: { createdAt: "asc" } },
  } satisfies Prisma.OrderItemSelect;

  const [unpaid, unpaidTotal, paid, paidSums] = await Promise.all([
    prisma.orderItem.findMany({ where: unpaidWhere, select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_PAGE_SIZE }),
    prisma.orderItem.count({ where: unpaidWhere }),
    prisma.orderItem.findMany({ where: paidWhere, select, orderBy: [{ workerPaidAt: "desc" }, { id: "desc" }], take: MAX_PAGE_SIZE }),
    prisma.orderItem.groupBy({ by: ["workerCostCurrency"], where: paidWhere, _sum: { workerCost: true }, _count: { _all: true } }),
  ]);

  const toRow = (item: (typeof unpaid)[number]): WorkerPayItemRow => ({
    id: item.id,
    orderId: item.order.id,
    orderNumber: item.order.orderNumber,
    serviceName: serviceLabel(item.service.name, item.service.category.name),
    amount: Number(item.workerCost),
    currency: item.workerCostCurrency,
    stage: workerPayStage(item.status, item.deliveryAcceptedAt !== null),
    paidAt: item.workerPaidAt,
    paidWith: item.paymentAllocations.map((allocation) => allocation.payment.paymentDate),
  });

  return {
    unpaid: { rows: unpaid.map(toRow), total: unpaidTotal },
    paid: {
      rows: paid.map(toRow),
      total: paidSums.reduce((sum, group) => sum + group._count._all, 0),
      byCurrency: sumByCurrency(paidSums.map((group) => ({ amount: Number(group._sum.workerCost ?? 0), currency: group.workerCostCurrency }))),
    },
  };
}

// ---------------------------------------------------------------------------
// Revenue, cost, expense and profit summaries
// ---------------------------------------------------------------------------

export type FinanceSummary = {
  revenueByCurrency: Record<string, number>;
  workerCostByCurrency: Record<string, number>;
  expensesByCurrency: Record<string, number>;
  /** Only populated for a currency where revenue, worker cost AND expenses all appear — see the file header. */
  profitByCurrency: Record<string, number>;
  recognizedOrderCount: number;
};

/** The Finance Overview's headline numbers for a date range, by `deliveredAt`. */
export async function getFinanceSummary(range: { start: Date; end: Date }): Promise<FinanceSummary> {
  const [orders, outsourcedItems, expenses] = await Promise.all([
    prisma.order.findMany({
      where: {
        status: { in: [...REVENUE_RECOGNIZED_STATUSES] },
        refunded: false,
        deliveredAt: { gte: range.start, lt: range.end },
      },
      select: { totalAmount: true, currency: true },
    }),
    prisma.orderItem.findMany({
      where: {
        status: { in: [...EARNED_ITEM_STATUSES] },
        outsourcedWorkerId: { not: null },
        workerCost: { not: null },
        finishedAt: { gte: range.start, lt: range.end },
      },
      select: { workerCost: true, workerCostCurrency: true },
    }),
    prisma.expense.findMany({
      where: { date: { gte: range.start, lt: range.end } },
      select: { amount: true, currency: true },
    }),
  ]);

  const revenueByCurrency = sumByCurrency(orders.map((o) => ({ amount: Number(o.totalAmount), currency: o.currency })));
  const workerCostByCurrency = sumByCurrency(
    outsourcedItems.map((i) => ({ amount: Number(i.workerCost), currency: i.workerCostCurrency })),
  );
  const expensesByCurrency = sumByCurrency(expenses.map((e) => ({ amount: Number(e.amount), currency: e.currency })));

  const profitByCurrency: Record<string, number> = {};
  for (const currency of Object.keys(revenueByCurrency)) {
    profitByCurrency[currency] = roundMoney(
      revenueByCurrency[currency] - (workerCostByCurrency[currency] ?? 0) - (expensesByCurrency[currency] ?? 0),
    );
  }

  return { revenueByCurrency, workerCostByCurrency, expensesByCurrency, profitByCurrency, recognizedOrderCount: orders.length };
}

export type RecognizedOrderRow = {
  id: string;
  orderNumber: number;
  totalAmount: string;
  currency: string;
  deliveredAt: Date | null;
  customerName: string | null;
};

const RECOGNIZED_ORDERS_CAP = 200;

/** Orders recognized as revenue in a range (specification Section 56), for the Revenue page's list. */
export async function listRecognizedOrders(range: { start: Date; end: Date }): Promise<RecognizedOrderRow[]> {
  const orders = await prisma.order.findMany({
    where: {
      status: { in: [...REVENUE_RECOGNIZED_STATUSES] },
      refunded: false,
      deliveredAt: { gte: range.start, lt: range.end },
    },
    select: {
      id: true,
      orderNumber: true,
      totalAmount: true,
      currency: true,
      deliveredAt: true,
      customer: { select: { name: true } },
    },
    orderBy: { deliveredAt: "desc" },
    take: RECOGNIZED_ORDERS_CAP,
  });

  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    totalAmount: order.totalAmount.toString(),
    currency: order.currency,
    deliveredAt: order.deliveredAt,
    customerName: order.customer?.name ?? null,
  }));
}

export type OrderProfitRow = {
  id: string;
  orderNumber: number;
  revenue: string;
  currency: string;
  workerCost: number;
  expenses: number;
  /** Only set when worker cost + expenses happen to share the revenue currency. */
  profit: number | null;
};

/**
 * Per-order profit rows for a range (specification Section 56's "Selling
 * Amount - Worker Cost - Other Cost = Order Profit"), via a couple of bulk
 * queries rather than one round trip per order.
 */
export async function listOrderProfitRows(range: { start: Date; end: Date }): Promise<OrderProfitRow[]> {
  const orders = await listRecognizedOrders(range);
  if (orders.length === 0) return [];
  const orderIds = orders.map((o) => o.id);

  const [itemGroups, expenseGroups] = await Promise.all([
    prisma.orderItem.groupBy({
      by: ["orderId", "workerCostCurrency"],
      where: {
        orderId: { in: orderIds },
        outsourcedWorkerId: { not: null },
        status: { in: [...EARNED_ITEM_STATUSES] },
        workerCost: { not: null },
      },
      _sum: { workerCost: true },
    }),
    prisma.expense.groupBy({
      by: ["orderId", "currency"],
      where: { orderId: { in: orderIds } },
      _sum: { amount: true },
    }),
  ]);

  const workerCostByOrder = new Map<string, Record<string, number>>();
  for (const group of itemGroups) {
    if (!group.orderId) continue;
    const byCurrency = workerCostByOrder.get(group.orderId) ?? {};
    byCurrency[group.workerCostCurrency] = roundMoney((byCurrency[group.workerCostCurrency] ?? 0) + Number(group._sum.workerCost ?? 0));
    workerCostByOrder.set(group.orderId, byCurrency);
  }

  const expensesByOrder = new Map<string, Record<string, number>>();
  for (const group of expenseGroups) {
    if (!group.orderId) continue;
    const byCurrency = expensesByOrder.get(group.orderId) ?? {};
    byCurrency[group.currency] = roundMoney((byCurrency[group.currency] ?? 0) + Number(group._sum.amount ?? 0));
    expensesByOrder.set(group.orderId, byCurrency);
  }

  return orders.map((order) => {
    const workerCostByCurrency = workerCostByOrder.get(order.id) ?? {};
    const expensesByCurrency = expensesByOrder.get(order.id) ?? {};
    const workerCost = workerCostByCurrency[order.currency] ?? 0;
    const expenses = expensesByCurrency[order.currency] ?? 0;
    const hasOtherCurrencyCosts =
      Object.keys(workerCostByCurrency).some((c) => c !== order.currency) ||
      Object.keys(expensesByCurrency).some((c) => c !== order.currency);

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      revenue: order.totalAmount,
      currency: order.currency,
      workerCost,
      expenses,
      profit: hasOtherCurrencyCosts ? null : roundMoney(Number(order.totalAmount) - workerCost - expenses),
    };
  });
}

export type OrderFinancials = {
  orderId: string;
  orderNumber: number;
  revenue: { amount: string; currency: string; recognized: boolean } | null;
  workerCostByCurrency: Record<string, number>;
  expensesByCurrency: Record<string, number>;
  profitByCurrency: Record<string, number>;
};

/** One order's Selling Amount / Worker Cost / Other Cost breakdown (specification Section 56). */
export async function getOrderFinancials(orderId: string): Promise<OrderFinancials | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      orderNumber: true,
      status: true,
      refunded: true,
      totalAmount: true,
      currency: true,
      items: { select: { workerCost: true, workerCostCurrency: true, outsourcedWorkerId: true, status: true } },
      expenses: { select: { amount: true, currency: true } },
    },
  });
  if (!order) return null;

  const recognized = REVENUE_RECOGNIZED_STATUSES.includes(order.status as (typeof REVENUE_RECOGNIZED_STATUSES)[number]) && !order.refunded;

  const workerCostByCurrency = sumByCurrency(
    order.items
      .filter((item) => item.outsourcedWorkerId && item.workerCost && EARNED_ITEM_STATUSES.includes(item.status as (typeof EARNED_ITEM_STATUSES)[number]))
      .map((item) => ({ amount: Number(item.workerCost), currency: item.workerCostCurrency })),
  );
  const expensesByCurrency = sumByCurrency(order.expenses.map((e) => ({ amount: Number(e.amount), currency: e.currency })));

  const profitByCurrency: Record<string, number> = {};
  if (recognized) {
    const revenueCurrency = order.currency;
    profitByCurrency[revenueCurrency] = roundMoney(
      Number(order.totalAmount) - (workerCostByCurrency[revenueCurrency] ?? 0) - (expensesByCurrency[revenueCurrency] ?? 0),
    );
  }

  return {
    orderId,
    orderNumber: order.orderNumber,
    revenue: { amount: order.totalAmount.toString(), currency: order.currency, recognized },
    workerCostByCurrency,
    expensesByCurrency,
    profitByCurrency,
  };
}
