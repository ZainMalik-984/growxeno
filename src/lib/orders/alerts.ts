import "server-only";

import type { OrderAlertAudience, OrderAlertCloseReason, OrderAlertLevel } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import { runTransaction, ServiceRejection, serviceFailure as failure, type ServiceResult } from "@/lib/db/transaction";
import { ALERT_MAX_NOTE, ALERT_MAX_TEXT, canManageOrderAlerts } from "./alert-rules";

/**
 * Order alert writes (rules in alert-rules.ts, documented in docs/ORDERS.md).
 * Each change, its activity line and its audit row commit together. A row is
 * never edited or deleted: it is closed, once, as resolved or replaced.
 */

const NOT_ALLOWED = "Only the team can manage order alerts.";

const NOUN: Record<OrderAlertAudience, { a: string; the: string }> = {
  INTERNAL: { a: "an internal alert", the: "the internal alert" },
  ALL: { a: "an alert for all", the: "the alert for all" },
};

const mayManage = (actor: Actor) => canManageOrderAlerts((key) => actor.permissions.has(key), actor.outsourcedWorkerId);

/** What closing a row writes. Giving up `openOrderId` frees the order's slot. */
const closed = (actor: Actor, reason: OrderAlertCloseReason) => ({
  openOrderId: null,
  closedAt: new Date(),
  closeReason: reason,
  closedById: actor.user.id,
  closedByLabel: actor.user.fullName.slice(0, 200),
});

const isUniqueViolation = (error: unknown) => (error as { code?: unknown } | null)?.code === "P2002";

/** Adds an alert, or with `replacesAlertId` saves a new version of that one. */
export async function raiseOrderAlert(
  actor: Actor,
  input: { orderId: string; body: string; audience: OrderAlertAudience; level: OrderAlertLevel; replacesAlertId: string | null },
): Promise<ServiceResult> {
  const { orderId, audience, level, replacesAlertId } = input;
  const body = input.body.trim();
  if (!mayManage(actor)) return failure(NOT_ALLOWED);
  if (!body) return failure("Write what needs attention.");
  if (body.length > ALERT_MAX_TEXT) return failure(`Keep it under ${ALERT_MAX_TEXT} characters.`);

  try {
    return await runTransaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { orderNumber: true } });
      if (!order) throw new ServiceRejection("That order no longer exists.");

      if (replacesAlertId) {
        // The old version is closed first, so the new one can take its slot. Matching only an
        // open row refuses a dialog that was opened before someone else changed the alert.
        const replaced = await tx.orderAlert.updateMany({
          where: { id: replacesAlertId, orderId, closedAt: null },
          data: closed(actor, "REPLACED"),
        });
        if (replaced.count === 0) throw new ServiceRejection("This alert changed. Reload to see the latest.");
      }

      await tx.orderAlert.create({
        data: {
          orderId,
          openOrderId: orderId,
          audience,
          level,
          body,
          createdById: actor.user.id,
          createdByLabel: actor.user.fullName.slice(0, 200),
        },
      });

      const action = replacesAlertId ? "order.alert_updated" : "order.alert_raised";
      const did = replacesAlertId ? `updated ${NOUN[audience].the}` : `raised ${NOUN[audience].a}`;
      const summary = `${actor.user.fullName} ${did} on order #${order.orderNumber}: ${body}`;
      await tx.orderActivity.create({
        data: { orderId, actorId: actor.user.id, actorLabel: actor.user.fullName, action, summary },
      });
      await recordAudit(tx, {
        actorUserId: actor.user.id,
        actorEmail: actor.user.email,
        action,
        entityType: "Order",
        entityId: orderId,
        summary,
        newValue: { audience, level, body, replacedAlertId: replacesAlertId },
      });
    });
  } catch (error) {
    // Two writers reached the same empty slot: the database let only one in.
    if (isUniqueViolation(error)) return failure("There is already an open alert for them. Reload to see it.");
    throw error;
  }
}

export async function resolveOrderAlert(
  actor: Actor,
  input: { orderId: string; alertId: string; note?: string },
): Promise<ServiceResult> {
  const { orderId, alertId } = input;
  const note = input.note?.trim() ?? "";
  if (!mayManage(actor)) return failure(NOT_ALLOWED);
  if (note.length > ALERT_MAX_NOTE) return failure(`Keep the note under ${ALERT_MAX_NOTE} characters.`);

  return runTransaction(async (tx) => {
    const alert = await tx.orderAlert.findFirst({
      where: { id: alertId, orderId },
      select: { body: true, audience: true, order: { select: { orderNumber: true } } },
    });
    if (!alert) throw new ServiceRejection("That alert no longer exists.");

    const resolved = await tx.orderAlert.updateMany({
      where: { id: alertId, orderId, closedAt: null },
      data: { ...closed(actor, "RESOLVED"), resolutionNote: note || null },
    });
    if (resolved.count === 0) throw new ServiceRejection("That alert was already resolved or replaced.");

    const summary = `${actor.user.fullName} resolved ${NOUN[alert.audience].the} on order #${alert.order.orderNumber}: ${alert.body}${note ? ` — ${note}` : ""}`;
    await tx.orderActivity.create({
      data: { orderId, actorId: actor.user.id, actorLabel: actor.user.fullName, action: "order.alert_resolved", summary },
    });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "order.alert_resolved",
      entityType: "Order",
      entityId: orderId,
      summary,
      newValue: { alertId, note: note || null },
    });
  });
}
