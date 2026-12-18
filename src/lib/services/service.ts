import "server-only";
import { STAT_KEYS } from "./tracked-stats";

import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import {
  runTransaction,
  ServiceRejection,
  serviceFailure as failure,
  type ServiceResult,
} from "@/lib/db/transaction";
import type { ServiceMetricType } from "./metric-type";

export type { ServiceResult };

/** Service write operations (specification Section 50). */

export type ServiceInput = {
  name: string;
  categoryId: string;
  description?: string;
  basePrice?: string | null;
  currency?: string;
  metricType?: ServiceMetricType | null;
  /** Non-metric services only: order items take a link, and whether it may be left empty. */
  hasLink?: boolean;
  linkOptional?: boolean;
  /** YouTube numbers to follow (2026-11-13); see tracked-stats.ts. */
  trackedStats?: readonly string[];
};

function normalizeServiceInput(input: ServiceInput) {
  return {
    name: input.name.trim(),
    categoryId: input.categoryId,
    description: input.description?.trim() || null,
    basePrice: input.basePrice?.trim() || null,
    currency: (input.currency?.trim() || "USD").toUpperCase(),
    metricType: input.metricType || null,
    hasLink: !input.metricType && Boolean(input.hasLink),
    linkOptional: !input.metricType && Boolean(input.hasLink) && Boolean(input.linkOptional),
    trackedStats: STAT_KEYS.filter((key) => input.trackedStats?.includes(key)),
  };
}

export async function createServiceRecord(
  actor: Actor,
  input: ServiceInput,
): Promise<ServiceResult<{ id: string }>> {
  const data = normalizeServiceInput(input);
  if (!data.name) return failure("Give the service a name.");
  if (!data.categoryId) return failure("Choose a category.");

  return runTransaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { id: data.categoryId },
      select: { id: true, name: true, isActive: true },
    });
    if (!category) throw new ServiceRejection("That category no longer exists.");
    if (!category.isActive) throw new ServiceRejection(`${category.name} is inactive. Activate the category first.`);

    const service = await tx.service.create({
      data: {
        name: data.name,
        categoryId: data.categoryId,
        description: data.description,
        basePrice: data.basePrice,
        currency: data.currency,
        metricType: data.metricType,
        hasLink: data.hasLink,
        linkOptional: data.linkOptional,
        trackedStats: data.trackedStats,
      },
      select: { id: true },
    });

    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "service.created",
      entityType: "Service",
      entityId: service.id,
      summary: `Created service ${data.name}`,
      newValue: { name: data.name, categoryId: data.categoryId },
    });

    return { id: service.id };
  });
}

export async function updateServiceRecord(
  actor: Actor,
  serviceId: string,
  input: ServiceInput,
): Promise<ServiceResult> {
  const data = normalizeServiceInput(input);
  if (!data.name) return failure("Give the service a name.");
  if (!data.categoryId) return failure("Choose a category.");

  return runTransaction(async (tx) => {
    const existing = await tx.service.findUnique({ where: { id: serviceId }, select: { name: true, isActive: true, categoryId: true } });
    if (!existing) throw new ServiceRejection("That service no longer exists.");

    const category = await tx.category.findUnique({
      where: { id: data.categoryId },
      select: { id: true, name: true, isActive: true },
    });
    if (!category) throw new ServiceRejection("That category no longer exists.");
    // An active service can't sit in an inactive category (2026-11-10).
    if (existing.isActive && !category.isActive && category.id !== existing.categoryId) {
      throw new ServiceRejection(`${category.name} is inactive. Activate it, or deactivate this service first.`);
    }

    await tx.service.update({
      where: { id: serviceId },
      data: {
        name: data.name,
        categoryId: data.categoryId,
        description: data.description,
        basePrice: data.basePrice,
        currency: data.currency,
        metricType: data.metricType,
        hasLink: data.hasLink,
        linkOptional: data.linkOptional,
        trackedStats: data.trackedStats,
      },
    });

    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "service.updated",
      entityType: "Service",
      entityId: serviceId,
      summary: `Updated service ${data.name}`,
      previousValue: { name: existing.name },
      newValue: { name: data.name },
    });
  });
}

export async function setServiceActive(
  actor: Actor,
  serviceId: string,
  isActive: boolean,
): Promise<ServiceResult> {
  return runTransaction(async (tx) => {
    const service = await tx.service.findUnique({
      where: { id: serviceId },
      select: { name: true, isActive: true, category: { select: { name: true, isActive: true } } },
    });
    if (!service) throw new ServiceRejection("That service no longer exists.");
    if (service.isActive === isActive) {
      throw new ServiceRejection(`${service.name} is already ${isActive ? "active" : "inactive"}.`);
    }
    if (isActive && !service.category.isActive) {
      throw new ServiceRejection(`${service.category.name} is inactive. Activate the category first.`);
    }

    // A change made by hand clears the "switched off with its category" mark.
    await tx.service.update({ where: { id: serviceId }, data: { isActive, deactivatedByCategory: false } });

    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: isActive ? "service.reactivated" : "service.deactivated",
      entityType: "Service",
      entityId: serviceId,
      summary: `${isActive ? "Reactivated" : "Deactivated"} ${service.name}`,
      previousValue: { isActive: service.isActive },
      newValue: { isActive },
    });
  });
}

export async function deleteServiceRecord(actor: Actor, serviceId: string): Promise<ServiceResult> {
  return runTransaction(async (tx) => {
    const service = await tx.service.findUnique({
      where: { id: serviceId },
      select: { name: true },
    });
    if (!service) throw new ServiceRejection("That service no longer exists.");

    await tx.service.delete({ where: { id: serviceId } });

    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "service.deleted",
      entityType: "Service",
      entityId: serviceId,
      summary: `Deleted service ${service.name}`,
      previousValue: { name: service.name },
    });
  });
}
