"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { authorizeAction } from "@/lib/auth/authorize";
import {
  createExpense,
  createExpenseCategory,
  setExpenseCategoryActive,
  updateExpense,
} from "./service";
import { getPayContext, paymentExists, type PayContext } from "./pay-context";
import { applyWorkerCredit, createWorkerPayment, deleteWorkerPayment, updateWorkerPayment } from "./payment-service";
import { removeReceipts, storeReceipts } from "./receipts";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const uuid = z.uuid("Invalid identifier.");
const moneyString = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a valid amount.");
const currencyCode = z.string().trim().length(3).default("USD");
const dateOnly = z.iso.date("Enter a valid date.");

function toDate(dateOnlyString: string): Date {
  return new Date(`${dateOnlyString}T00:00:00.000Z`);
}

// ---------------------------------------------------------------------------
// Expense categories
// ---------------------------------------------------------------------------

export async function createExpenseCategoryAction(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ name: z.string().trim().min(1, "Name is required.").max(80) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("finance.expenses.create");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await createExpenseCategory(auth.actor, parsed.data.name);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/finance/expenses");
  return { ok: true, message: "Category created." };
}

export async function setExpenseCategoryActiveAction(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ id: uuid, isActive: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("finance.expenses.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await setExpenseCategoryActive(auth.actor, parsed.data.id, parsed.data.isActive);
  if (result.ok) revalidatePath("/finance/expenses");
  return result.ok
    ? { ok: true, message: parsed.data.isActive ? "Category reactivated." : "Category deactivated." }
    : { ok: false, error: result.error };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

const expenseInputSchema = z.object({
  amount: moneyString,
  currency: currencyCode,
  categoryId: uuid,
  date: dateOnly,
  description: z.string().trim().max(2000).optional(),
  orderId: uuid.nullable().optional(),
  paidById: uuid.nullable().optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function createExpenseAction(input: unknown): Promise<ActionResult> {
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("finance.expenses.create");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await createExpense(auth.actor, { ...parsed.data, date: toDate(parsed.data.date) });
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/finance/expenses");
  revalidatePath("/finance");
  return { ok: true, message: "Expense recorded." };
}

const idSchema = z.object({ id: uuid });

export async function updateExpenseAction(input: unknown): Promise<ActionResult> {
  const parsed = idSchema.extend(expenseInputSchema.shape).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("finance.expenses.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await updateExpense(auth.actor, parsed.data.id, { ...parsed.data, date: toDate(parsed.data.date) });
  if (result.ok) {
    revalidatePath("/finance/expenses");
    revalidatePath("/finance");
  }
  return result.ok ? { ok: true, message: "Expense updated." } : { ok: false, error: result.error };
}

// ---------------------------------------------------------------------------
// Worker payments
// ---------------------------------------------------------------------------

const workerPaymentInputSchema = z.object({
  workerId: uuid.nullable().optional(),
  outsourcedWorkerId: uuid.nullable().optional(),
  amount: moneyString,
  currency: currencyCode,
  paymentDate: dateOnly,
  reference: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(2000).optional(),
});

/** Which tasks to pay, and what the dialog showed that would come to. */
const taskChoiceSchema = z.object({
  mode: z.enum(["lump", "tasks"]),
  taskIds: z.array(uuid).max(1000),
  expected: z.object({ paid: z.array(uuid).max(1000), left: z.number().int().min(0) }).nullable(),
});

const newPaymentSchema = workerPaymentInputSchema.extend(taskChoiceSchema.shape).extend({ requestId: uuid });
const paymentChangeSchema = idSchema.extend(workerPaymentInputSchema.shape).extend({ removeReceiptIds: z.array(uuid).max(20) });

/** A payment comes as form data so the receipt images travel with it: the fields as JSON, then the files. */
function readPaymentForm(formData: unknown): { data: unknown; files: File[] } | null {
  if (!(formData instanceof FormData)) return null;
  const raw = formData.get("data");
  if (typeof raw !== "string") return null;
  try {
    const files = formData.getAll("receipts").filter((value): value is File => value instanceof File && value.size > 0);
    return { data: JSON.parse(raw), files };
  } catch {
    return null;
  }
}

function revalidatePayments(outsourcedWorkerId: string | null | undefined): void {
  revalidatePath("/finance/worker-payments");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  if (outsourcedWorkerId) revalidatePath(`/outsourced-workers/${outsourcedWorkerId}`);
}

const taskCount = (count: number) => `${count} task${count === 1 ? "" : "s"} marked paid`;

/** What the payment dialog needs about one worker: tasks, credit and how to pay them. */
export async function getPayContextAction(input: unknown): Promise<{ ok: true; context: PayContext } | { ok: false; error: string }> {
  const parsed = z.object({ outsourcedWorkerId: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  return { ok: true, context: await getPayContext(parsed.data.outsourcedWorkerId) };
}

export async function createWorkerPaymentAction(formData: unknown): Promise<ActionResult> {
  const form = readPaymentForm(formData);
  const parsed = newPaymentSchema.safeParse(form?.data);
  if (!form || !parsed.success) return { ok: false, error: parsed.error?.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  const stored = await storeReceipts(parsed.data.requestId, form.files);
  if (!stored.ok) return { ok: false, error: stored.error };

  let result;
  try {
    result = await createWorkerPayment(auth.actor, {
      ...parsed.data,
      paymentDate: toDate(parsed.data.paymentDate),
      receiptPaths: stored.paths,
    });
  } catch (error) {
    // The save may or may not have happened; only drop the files if it did not.
    if (!(await paymentExists(parsed.data.requestId))) await removeReceipts(stored.paths);
    throw error;
  }
  if (!result.ok || result.data.duplicate) await removeReceipts(stored.paths);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePayments(parsed.data.outsourcedWorkerId);
  return { ok: true, message: result.data.paid > 0 ? `Payment recorded. ${taskCount(result.data.paid)}.` : "Payment recorded." };
}

/** Pays tasks from the credit already held, without a new payment. */
export async function applyWorkerCreditAction(input: unknown): Promise<ActionResult> {
  const parsed = taskChoiceSchema.extend({ outsourcedWorkerId: uuid, currency: currencyCode }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await applyWorkerCredit(auth.actor, parsed.data);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePayments(parsed.data.outsourcedWorkerId);
  return { ok: true, message: `Credit used. ${taskCount(result.data.paid)}.` };
}

export async function updateWorkerPaymentAction(formData: unknown): Promise<ActionResult> {
  const form = readPaymentForm(formData);
  const parsed = paymentChangeSchema.safeParse(form?.data);
  if (!form || !parsed.success) return { ok: false, error: parsed.error?.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  const stored = await storeReceipts(parsed.data.id, form.files);
  if (!stored.ok) return { ok: false, error: stored.error };

  const result = await updateWorkerPayment(auth.actor, {
    ...parsed.data,
    paymentDate: toDate(parsed.data.paymentDate),
    addReceiptPaths: stored.paths,
  });
  if (!result.ok) {
    await removeReceipts(stored.paths);
    return { ok: false, error: result.error };
  }
  await removeReceipts(result.data.removedPaths);
  revalidatePayments(result.data.outsourcedWorkerId);
  return { ok: true, message: "Payment updated." };
}

export async function deleteWorkerPaymentAction(input: unknown): Promise<ActionResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await deleteWorkerPayment(auth.actor, parsed.data.id);
  if (!result.ok) return { ok: false, error: result.error };
  await removeReceipts(result.data.removedPaths);
  revalidatePayments(result.data.outsourcedWorkerId);
  return { ok: true, message: "Payment deleted." };
}
