import "server-only";

import { prisma } from "@/lib/db/prisma";
import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import type { ParsedFiverrOrder } from "./parser";

export type ProcessResult =
  | { status: "created"; orderId: string; orderNumber: number }
  | { status: "duplicate" }
  | { status: "no_account" };

type CreatorInfo = { id: string; email: string; label: string };

/** Find or create a Customer keyed on the Fiverr username extracted from the email. */
async function upsertCustomerByFiverrUsername(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  fiverrUsername: string,
): Promise<string> {
  const existing = await tx.customer.findFirst({
    where: { fiverrUsername },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await tx.customer.create({
    data: { name: fiverrUsername, username: fiverrUsername, fiverrUsername },
    select: { id: true },
  });
  return created.id;
}

async function executeOrderCreation(
  parsed: ParsedFiverrOrder,
  fiverrAccountId: string,
  creator: CreatorInfo,
): Promise<ProcessResult> {
  const fiverrAccount = await prisma.fiverrAccount.findUnique({
    where: { id: fiverrAccountId },
    select: { id: true },
  });
  if (!fiverrAccount) return { status: "no_account" };

  const gigNote = parsed.gigTitle ? ` Gig: ${parsed.gigTitle}.` : "";
  const buyerNote = parsed.buyerName ? ` Buyer: ${parsed.buyerName}.` : "";
  const requirementsNote = parsed.requirements ? `\n\nRequirements:\n${parsed.requirements}` : "";

  return prisma.$transaction(async (tx) => {
    const customerId = parsed.buyerName
      ? await upsertCustomerByFiverrUsername(tx, parsed.buyerName)
      : null;

    const order = await tx.order.create({
      data: {
        source: "FIVERR",
        fiverrAccountId,
        externalReference: parsed.orderId,
        orderDate: parsed.orderDate,
        status: "PENDING",
        totalAmount: parsed.amount,
        currency: parsed.currency,
        customerId,
        notes: `Auto-imported from Fiverr email.${buyerNote}${gigNote}${requirementsNote}`,
        createdById: creator.id,
      },
      select: { id: true, orderNumber: true },
    });

    await tx.orderActivity.create({
      data: {
        orderId: order.id,
        actorId: creator.id,
        actorLabel: creator.label,
        action: "order.created",
        summary: `Order #${order.orderNumber} auto-created from Fiverr order email ${parsed.orderId}`,
      },
    });

    await recordAudit(tx, {
      actorUserId: creator.id,
      actorEmail: creator.email,
      action: "order.created",
      entityType: "Order",
      entityId: order.id,
      summary: `Auto-created order #${order.orderNumber} from Fiverr email (${parsed.orderId})`,
      newValue: {
        source: "FIVERR",
        fiverrAccountId,
        externalReference: parsed.orderId,
        buyerName: parsed.buyerName,
      },
    });

    return { status: "created" as const, orderId: order.id, orderNumber: order.orderNumber };
  });
}

/**
 * Create an Order from a parsed Fiverr order email (IMAP auto-import path).
 *
 * Uses Prisma directly (no Actor layer) because this runs in a trusted,
 * signature-verified webhook context. The first active admin user in the
 * database is recorded as the creator so the audit trail is meaningful.
 */
export async function createOrderFromEmail(
  parsed: ParsedFiverrOrder,
  fiverrAccountId: string,
): Promise<ProcessResult> {
  const existing = await prisma.order.findFirst({
    where: { externalReference: parsed.orderId },
    select: { id: true },
  });
  if (existing) return { status: "duplicate" };

  const adminUser = await prisma.user.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, fullName: true },
  });
  if (!adminUser) {
    throw new Error("No active users found to attribute the auto-created order to.");
  }

  return executeOrderCreation(parsed, fiverrAccountId, {
    id: adminUser.id,
    email: adminUser.email,
    label: "System (Fiverr Email Import)",
  });
}

/**
 * Create an Order from a parsed Fiverr order email (manual create button path).
 *
 * Uses the authenticated actor so the audit trail shows who clicked the button.
 */
export async function createOrderFromEmailManual(
  actor: Actor,
  parsed: ParsedFiverrOrder,
  fiverrAccountId: string,
): Promise<ProcessResult> {
  const existing = await prisma.order.findFirst({
    where: { externalReference: parsed.orderId },
    select: { id: true },
  });
  if (existing) return { status: "duplicate" };

  return executeOrderCreation(parsed, fiverrAccountId, {
    id: actor.user.id,
    email: actor.user.email,
    label: actor.user.fullName ?? actor.user.email,
  });
}
