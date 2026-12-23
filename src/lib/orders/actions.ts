"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { authorizeAction } from "@/lib/auth/authorize";
import { parseInstant } from "@/lib/time/pkt";
import { canChangeWholeOrderStatus } from "./visibility";
import {
  acceptItemDelivery,
  setItemWorkerPaid,
  addOrderItem,
  addOrderItemLink,
  addOrderNote,
  assignOrderItemWorker,
  cancelOrderItemWithAdjustedCost,
  changeOrderItemStatus,
  changeOrderStatus,
  createOrder,
  removeOrderItem,
  removeOrderItemLink,
  updateOrder,
  setOrderItemDeadline,
  updateOrderItem,
  updateOrderItemProgress,
  reassignRemainder,
  rejectTask,
  deleteOrder,
} from "./service";
import { readStatsAfterSave, refreshItemStats } from "@/lib/youtube/stats-service";
import { prepareAssignmentMessages, type AssignmentMessageOutcome } from "./assignment-notify";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const uuid = z.uuid("Invalid identifier.");
const moneyString = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a valid amount.");
// Owner-directed simplification (confirmed directly, 2026-09-27: "currently
// there are only two sources for order Fiverr and External"), replacing the
// original generic four-value enum.
const orderSourceSchema = z.enum(["FIVERR", "EXTERNAL"]);

/**
 * A deadline is a plain string all the way to `new Date(...)` in
 * `normalizeOrderInput`/service.ts — without this, a malformed value
 * silently became `Invalid Date` instead of a caught validation error
 * (found 2026-10-09 during the order-creation simplification pass).
 * Accepts the empty/absent case (still optional) and anything
 * `parseInstant` can read, including `datetime-local`'s "no seconds, no
 * timezone" format, which means Pakistan time.
 */
const deadlineSchema = z
  .string()
  .nullable()
  .optional()
  .refine((value) => !value || parseInstant(value) !== null, "Enter a valid deadline.");

/**
 * Cross-field: a Fiverr-sourced order needs one of your Fiverr accounts
 * (confirmed directly, 2026-09-27: "fiverr account should be taken if
 * source is Fiverr"). Unified here into one schema-level check
 * (2026-10-09) — previously duplicated as a client-side disabled-button
 * condition AND a server-side `createOrder`/`updateOrder` check; the
 * service-layer check stays as defense in depth for any other caller, but
 * this is now the ONE place the Action boundary itself enforces it, with a
 * normal field-level error instead of an inertly disabled button.
 */
function requireFiverrAccountForFiverrSource(data: { source: string; fiverrAccountId?: string | null }, ctx: z.RefinementCtx) {
  if (data.source === "FIVERR" && !data.fiverrAccountId) {
    ctx.addIssue({ code: "custom", message: "Choose which Fiverr account this order came in on.", path: ["fiverrAccountId"] });
  }
}

// ---------------------------------------------------------------------------
// Order
// ---------------------------------------------------------------------------

const orderInputSchema = z.object({
  source: orderSourceSchema,
  externalReference: z.string().trim().max(160).optional(),
  customerId: uuid.nullable().optional(),
  // Required by the service layer when source === "FIVERR" — see
  // `requireFiverrAccountForFiverrSource`; ignored, and forced to null, for
  // an EXTERNAL order.
  fiverrAccountId: uuid.nullable().optional(),
  deadline: deadlineSchema,
  // When the order came in (2026-11-18, owner request): editable, e.g. for orders entered late. Defaults to now.
  orderedAt: z
    .string()
    .nullable()
    .optional()
    .refine((value) => !value || parseInstant(value) !== null, "Enter a valid order date.")
    .refine((value) => !value || (parseInstant(value)?.getTime() ?? 0) <= Date.now() + 60 * 60 * 1000, "The order date can't be in the future."),
  notes: z.string().trim().max(4000).optional(),
  currency: z.string().trim().length(3).optional(),
  // The whole order's price (owner-directed redesign, confirmed directly
  // 2026-09-27) — optional, same looseness as the deadline before Process Order.
  totalAmount: z.union([moneyString, z.literal("")]).optional(),
});

export type CreateOrderActionResult =
  | { ok: true; message: string; orderId: string }
  | { ok: false; error: string };

export async function createOrderAction(input: unknown): Promise<CreateOrderActionResult> {
  const parsed = orderInputSchema.superRefine(requireFiverrAccountForFiverrSource).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.create");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await createOrder(auth.actor, parsed.data);
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/orders");
  return { ok: true, message: "Order created.", orderId: result.data.id };
}

const orderIdSchema = z.object({ orderId: uuid });

export async function updateOrderAction(input: unknown): Promise<ActionResult> {
  const parsed = orderIdSchema.extend(orderInputSchema.shape).superRefine(requireFiverrAccountForFiverrSource).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await updateOrder(auth.actor, parsed.data.orderId, parsed.data);
  if (result.ok) {
    revalidatePath(`/orders/${parsed.data.orderId}`);
    revalidatePath("/orders");
  }
  return result.ok ? { ok: true, message: "Order updated." } : { ok: false, error: result.error };
}

// ---------------------------------------------------------------------------
// Order status
// ---------------------------------------------------------------------------

const changeStatusSchema = z.object({
  orderId: uuid,
  // Only the manual steps: every other order status is calculated from the
  // items (owner-directed rework, 2026-11-03 — see state-machine.ts).
  status: z.enum(["DELIVERED", "FINALIZED", "CANCELLED"]),
  reason: z.string().trim().max(1000).optional(),
});

export async function changeOrderStatusAction(input: unknown): Promise<ActionResult> {
  const parsed = changeStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };
  // `orders.change_status` is shared with ITEM status changes, which an
  // External Worker needs for their own items. The whole order's status is
  // only for people who manage every order (owner request, 2026-11-03):
  // without this, a worker could move or cancel any order, even one they
  // have no item on.
  if (!canChangeWholeOrderStatus((key) => auth.actor.permissions.has(key))) {
    return { ok: false, error: "Only people who manage all orders can change an order's status." };
  }

  const result = await changeOrderStatus(auth.actor, parsed.data.orderId, parsed.data.status, parsed.data.reason);
  if (result.ok) {
    revalidatePath(`/orders/${parsed.data.orderId}`);
    revalidatePath("/orders");
  }
  return result.ok ? { ok: true, message: "Status updated." } : { ok: false, error: result.error };
}


// ---------------------------------------------------------------------------
// Order items
// ---------------------------------------------------------------------------

const orderItemInputSchema = z.object({
  serviceId: uuid,
  description: z.string().trim().max(4000).optional(),
  deadline: deadlineSchema,
  // Only meaningful when the chosen service has a metric type — the service
  // layer enforces that requirement (it alone knows the service's metricType),
  // so these are just format checks here, not requiredness.
  channelLink: z.union([z.url("Enter a valid URL, including https://."), z.literal("")]).optional(),
  targetCount: z.coerce.number().int().min(0, "Cannot be negative.").optional(),
  currentCount: z.coerce.number().int().min(0, "Cannot be negative.").optional(),
  // Editable on an existing item (2026-11-18, owner request): where the work started from.
  startingCount: z.coerce.number().int().min(0, "Cannot be negative.").optional(),
  // No workerCost/workerCostCurrency here, 2026-10-08 — see service.ts's
  // OrderItemInput doc comment: cost now lives entirely with assignment.
});

export type AddOrderItemActionResult =
  | { ok: true; message: string; itemId: string }
  | { ok: false; error: string };

export async function addOrderItemAction(input: unknown): Promise<AddOrderItemActionResult> {
  const parsed = orderIdSchema.extend(orderItemInputSchema.shape).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.create");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await addOrderItem(auth.actor, parsed.data.orderId, {
    ...parsed.data,
    channelLink: parsed.data.channelLink || null,
    targetCount: parsed.data.targetCount ?? null,
    currentCount: parsed.data.currentCount ?? null,
  });
  if (!result.ok) return { ok: false, error: result.error };

  // First reading of a YouTube link becomes the item's baseline (2026-11-10).
  await readStatsAfterSave(result.data.id, auth.actor);
  revalidatePath(`/orders/${parsed.data.orderId}`);
  return { ok: true, message: "Item added.", itemId: result.data.id };
}

const itemIdSchema = z.object({ itemId: uuid });

/**
 * Sets an item's worker deadline by hand, or resets it to automatic
 * (`deadline: null`). The browser sends a full ISO timestamp, so the time
 * the person picked in their own timezone is the time stored.
 */
export async function setOrderItemDeadlineAction(input: unknown): Promise<ActionResult> {
  const parsed = itemIdSchema
    .extend({ deadline: z.iso.datetime({ offset: true, message: "Enter a valid date and time." }).nullable() })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await setOrderItemDeadline(
    auth.actor,
    parsed.data.itemId,
    parsed.data.deadline ? parseInstant(parsed.data.deadline) : null,
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.overridden ? "Item deadline updated." : "Item deadline set back to automatic." };
}

export async function updateOrderItemAction(input: unknown): Promise<ActionResult> {
  const parsed = itemIdSchema.extend(orderItemInputSchema.shape).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await updateOrderItem(auth.actor, parsed.data.itemId, {
    ...parsed.data,
    channelLink: parsed.data.channelLink || null,
    targetCount: parsed.data.targetCount ?? null,
    currentCount: parsed.data.currentCount ?? null,
  });
  if (!result.ok) return { ok: false, error: result.error };
  if (result.data.linkChanged) await readStatsAfterSave(parsed.data.itemId, auth.actor);
  return { ok: true, message: "Item updated." };
}

export async function removeOrderItemAction(input: unknown): Promise<ActionResult> {
  const parsed = itemIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await removeOrderItem(auth.actor, parsed.data.itemId);
  return result.ok ? { ok: true, message: "Item removed." } : { ok: false, error: result.error };
}

// Assignment is External-Worker-only, 2026-10-08 — see assignOrderItemWorker's
// doc comment in service.ts. `cost` distinguishes "not sent at all" (service
// auto-computes from the worker's rate) from "sent as ''" (explicitly no
// cost) via `.optional()` without a default — both are valid, that's why it
// isn't just `moneyString.optional()`.
const assignWorkerSchema = z.object({
  itemId: uuid,
  outsourcedWorkerId: uuid.nullable(),
  cost: z.union([moneyString, z.literal("")]).optional(),
  costCurrency: z.string().trim().length(3).optional(),
});

export type AssignWorkerActionResult =
  | { ok: true; message: string; delivery: AssignmentMessageOutcome | null }
  | { ok: false; error: string };

export async function assignOrderItemWorkerAction(input: unknown): Promise<AssignWorkerActionResult> {
  const parsed = assignWorkerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };

  const auth = await authorizeAction("orders.assign");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await assignOrderItemWorker(auth.actor, parsed.data.itemId, {
    outsourcedWorkerId: parsed.data.outsourcedWorkerId,
    cost: parsed.data.cost,
    costCurrency: parsed.data.costCurrency,
  });
  if (!result.ok) return { ok: false, error: result.error };

  // A newly assigned worker gets the task by email and/or a prefilled WhatsApp (2026-11-11).
  const delivery = result.data.notify
    ? await prepareAssignmentMessages(parsed.data.itemId, { sendEmail: true }).catch(() => null)
    : null;
  return { ok: true, message: "Assignment updated.", delivery };
}

export type AssignmentMessageActionResult =
  | { ok: true; message: string; delivery: AssignmentMessageOutcome }
  | { ok: false; error: string };

/**
 * "Message worker" on an assigned item: the prefilled WhatsApp link again,
 * and — with `resendEmail` — the email sent once more (2026-11-11).
 */
export async function getAssignmentMessageAction(input: unknown): Promise<AssignmentMessageActionResult> {
  const parsed = itemIdSchema.extend({ resendEmail: z.boolean().optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.assign");
  if (!auth.ok) return { ok: false, error: auth.message };

  const delivery = await prepareAssignmentMessages(parsed.data.itemId, { sendEmail: parsed.data.resendEmail === true });
  if (!delivery) return { ok: false, error: "This item has no outsourced worker." };
  return {
    ok: true,
    message: delivery.email.status === "sent" ? `Email sent to ${delivery.email.to}.` : "Message ready.",
    delivery,
  };
}

const changeItemStatusSchema = z.object({
  itemId: uuid,
  status: z.enum(["PENDING", "PROCESSING", "DONE", "REFILL", "CANCELLED"]),
  forceComplete: z.boolean().optional(),
});

export async function changeOrderItemStatusAction(input: unknown): Promise<ActionResult> {
  const parsed = changeItemStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };

  // Marking done checks YouTube first (2026-11-12): read the latest count, then the service compares it to the target.
  if (parsed.data.status === "DONE") {
    await refreshItemStats(parsed.data.itemId, { trigger: "MANUAL", actor: auth.actor }).catch(() => undefined);
  }

  const result = await changeOrderItemStatus(auth.actor, parsed.data.itemId, parsed.data.status, { forceComplete: parsed.data.forceComplete });
  return result.ok ? { ok: true, message: "Item status updated." } : { ok: false, error: result.error };
}

/** The team accepts a worker's delivery, which puts its pay in their balance (2026-11-12). */
export async function acceptItemDeliveryAction(input: unknown): Promise<ActionResult> {
  const parsed = itemIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await acceptItemDelivery(auth.actor, parsed.data.itemId);
  return result.ok ? { ok: true, message: "Delivery accepted." } : { ok: false, error: result.error };
}

const updateItemProgressSchema = z.object({
  itemId: uuid,
  currentCount: z.number().int().min(0, "Enter a whole number, zero or more."),
});

const itemPaidSchema = z.object({ itemId: uuid, paid: z.boolean() });

/** Mark an item's worker pay as paid, or not (2026-11-18): left out of the worker's earnings. */
export async function setItemWorkerPaidAction(input: unknown): Promise<ActionResult> {
  const parsed = itemPaidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("finance.worker_payments.manage");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await setItemWorkerPaid(auth.actor, parsed.data.itemId, parsed.data.paid);
  return result.ok ? { ok: true, message: parsed.data.paid ? "Marked as paid." : "Marked as not paid." } : { ok: false, error: result.error };
}

export async function updateOrderItemProgressAction(input: unknown): Promise<ActionResult> {
  const parsed = updateItemProgressSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await updateOrderItemProgress(auth.actor, parsed.data.itemId, parsed.data.currentCount);
  return result.ok ? { ok: true, message: "Progress updated." } : { ok: false, error: result.error };
}

const cancelWithAdjustedCostSchema = z.object({
  itemId: uuid,
  adjustedWorkerCost: z.union([moneyString, z.literal("")]).optional(),
  note: z.string().trim().min(1, "Explain why this item is being cancelled."),
});

export async function cancelOrderItemWithAdjustedCostAction(input: unknown): Promise<ActionResult> {
  const parsed = cancelWithAdjustedCostSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await cancelOrderItemWithAdjustedCost(auth.actor, parsed.data.itemId, {
    adjustedWorkerCost: parsed.data.adjustedWorkerCost || undefined,
    note: parsed.data.note,
  });
  return result.ok ? { ok: true, message: "Item cancelled." } : { ok: false, error: result.error };
}

// ---------------------------------------------------------------------------
// Order Item links
// ---------------------------------------------------------------------------

const addLinkSchema = z.object({
  itemId: uuid,
  url: z.url("Enter a valid URL, including https://."),
  label: z.string().trim().max(80).optional(),
});

export async function addOrderItemLinkAction(input: unknown): Promise<ActionResult> {
  const parsed = addLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  // Two ways in: `orders.edit` (an editor, any item) or `orders.files.upload`
  // (a worker attaching their own deliverable link — the service layer below
  // restricts the latter to items the actor is actually assigned to).
  const editAuth = await authorizeAction("orders.edit");
  const auth = editAuth.ok ? editAuth : await authorizeAction("orders.files.upload");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await addOrderItemLink(auth.actor, parsed.data.itemId, parsed.data);
  return result.ok ? { ok: true, message: "Link added." } : { ok: false, error: result.error };
}

const linkIdSchema = z.object({ linkId: uuid });

export async function removeOrderItemLinkAction(input: unknown): Promise<ActionResult> {
  const parsed = linkIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const auth = await authorizeAction("orders.edit");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await removeOrderItemLink(auth.actor, parsed.data.linkId);
  return result.ok ? { ok: true, message: "Link removed." } : { ok: false, error: result.error };
}

// ---------------------------------------------------------------------------
// Order notes
// ---------------------------------------------------------------------------

const addNoteSchema = z.object({ orderId: uuid, body: z.string().trim().min(1, "Write a note first.").max(4000) });

export async function addOrderNoteAction(input: unknown): Promise<ActionResult> {
  const parsed = addNoteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const auth = await authorizeAction("orders.comment");
  if (!auth.ok) return { ok: false, error: auth.message };

  const result = await addOrderNote(auth.actor, parsed.data.orderId, parsed.data.body);
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath(`/orders/${parsed.data.orderId}`);
  return { ok: true, message: "Note added." };
}


const reassignRemainderSchema = z.object({
  requestId: uuid,
  outsourcedWorkerId: uuid,
  cost: z.union([moneyString, z.literal("")]),
  costCurrency: z.string().trim().length(3, "Choose a currency."),
  previousWorkerCost: moneyString,
});

/**
 * The worker couldn't continue (2026-11-11): cancels their item with what
 * they're owed for the part done, and gives what's left to another worker as
 * a new item. Then tells the new worker by email / WhatsApp like any assignment.
 */
export async function reassignRemainderAction(
  input: unknown,
): Promise<{ ok: true; message: string; newItemId: string; delivery: AssignmentMessageOutcome | null } | { ok: false; error: string }> {
  const parsed = reassignRemainderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const auth = await authorizeAction("orders.assign");
  if (!auth.ok) return { ok: false, error: auth.message };
  if (!auth.actor.permissions.has("orders.create")) return { ok: false, error: "You don't have permission to add order items." };

  const result = await reassignRemainder(auth.actor, parsed.data);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/orders", "layout");
  revalidatePath("/dashboard");
  const delivery = await prepareAssignmentMessages(result.data.newItemId, { sendEmail: true }).catch(() => null);
  return { ok: true, message: "Done. Their part is marked completed, and what's left is a new item for the new worker.", newItemId: result.data.newItemId, delivery };
}

const rejectTaskSchema = z.object({ itemId: uuid, reason: z.string().max(2000).default("") });

/** A worker turns down a task they haven't accepted yet (2026-11-12). */
export async function rejectTaskAction(input: unknown): Promise<ActionResult> {
  const parsed = rejectTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const auth = await authorizeAction("orders.change_status");
  if (!auth.ok) return { ok: false, error: auth.message };
  const result = await rejectTask(auth.actor, parsed.data.itemId, parsed.data.reason);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/orders", "layout");
  revalidatePath("/dashboard");
  return { ok: true, message: "Task rejected. The team has been told." };
}

export async function deleteOrderAction(input: unknown): Promise<ActionResult> {
  const parsed = orderIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const auth = await authorizeAction("orders.delete");
  if (!auth.ok) return { ok: false, error: auth.message };
  const result = await deleteOrder(auth.actor, parsed.data.orderId);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/orders");
  return { ok: true, message: "Order deleted." };
}
