"use client";

import { computeAssignmentCost } from "@/lib/orders/rate";
import type { Workload } from "@/lib/outsourced-workers/workload";
import { safeExternalHref } from "@/lib/orders/url-normalize";
import { SERVICE_METRIC_TYPE_LABELS, type ServiceMetricType } from "@/lib/services/metric-type";
import { linkFieldFor, platformOf } from "@/lib/services/link-field";
import { youtubeLinkProblem } from "@/lib/youtube/link";
import type { ServicePickerRow } from "@/lib/services/queries";

/**
 * One item on the New Order form (2026-11-03: an order can now be created
 * with several items at once). Same starting-count / required-count meaning
 * as the Add Item dialog (docs/ORDERS.md §13): "required" is how many MORE
 * are wanted; the stored target is current + required.
 */
export type DraftItem = {
  readonly key: string;
  readonly serviceId: string;
  readonly channelLink: string;
  readonly startingCount: string;
  readonly requiredCount: string;
  /** Outsourced worker to assign once the item exists; "" = not yet (2026-11-12). */
  readonly workerId: string;
  /** Typed cost, or null to use the worker's rate. */
  readonly workerCost: string | null;
  readonly workerCostCurrency: string | null;
};

/** A worker who can be picked on the New Order form, with their rates and current load. */
export type AssignableWorker = {
  id: string;
  name: string;
  rates: readonly { serviceId: string; rate: string; currency: string }[];
  workload: Workload;
};

const MONEY = /^\d+(\.\d{1,2})?$/;

/** The cost that will be saved: what was typed, else the worker's rate × the units asked for. */
export function draftCost(item: DraftItem, services: readonly ServicePickerRow[], workers: readonly AssignableWorker[]) {
  if (!item.workerId) return null;
  const d = describeItem(item, services);
  const rate = workers.find((w) => w.id === item.workerId)?.rates.find((r) => r.serviceId === item.serviceId) ?? null;
  const auto = computeAssignmentCost(
    { metricType: d.metricType, targetCount: d.targetValue, startingCount: d.startingValue },
    rate ? { rate: rate.rate, currency: rate.currency } : null,
  );
  return {
    cost: item.workerCost ?? auto?.cost ?? "",
    currency: item.workerCostCurrency ?? auto?.currency ?? "PKR",
    hasRate: rate !== null,
  };
}

export type ItemFieldKey = "service" | "channelLink" | "currentCount" | "requiredCount" | "workerCost";
export type ItemErrors = Partial<Record<ItemFieldKey, string>>;

const WHOLE_NUMBER = /^\d+$/;

/** Accepts "1,000" or "1 000" as well as "1000". */
const cleanCount = (value: string) => value.replace(/[\s,]/g, "");

export const formatCount = (n: number) => n.toLocaleString("en-US");

/** DOM id of one field of one item — the first invalid one gets focus. */
export const itemFieldId = (key: string, field: ItemFieldKey) =>
  `order-item-${key}-${
    { service: "service", channelLink: "channel-link", currentCount: "starting-count", requiredCount: "required-count", workerCost: "worker-cost" }[field]
  }`;

export const ITEM_FIELD_ORDER: readonly ItemFieldKey[] = ["service", "channelLink", "currentCount", "requiredCount", "workerCost"];

/** Derived numbers for one item: metric, start, how many more, target. */
export function describeItem(item: DraftItem, services: readonly ServicePickerRow[]) {
  const service = services.find((s) => s.id === item.serviceId) ?? null;
  const metricType: ServiceMetricType | null = service?.metricType ?? null;
  const startingClean = cleanCount(item.startingCount);
  const requiredClean = cleanCount(item.requiredCount);
  const startingValue = startingClean !== "" && WHOLE_NUMBER.test(startingClean) ? Number(startingClean) : 0;
  const requiredValue = requiredClean !== "" && WHOLE_NUMBER.test(requiredClean) ? Number(requiredClean) : null;
  const targetValue = requiredValue !== null ? startingValue + requiredValue : null;
  const metricUnit = metricType ? SERVICE_METRIC_TYPE_LABELS[metricType].toLowerCase() : "";
  return { service, metricType, startingClean, requiredClean, startingValue, requiredValue, targetValue, metricUnit };
}

/**
 * Same rules the server applies, checked before the order exists.
 * `allowEmpty`: a lone item with no service just means "no item yet".
 */
export function validateItem(item: DraftItem, services: readonly ServicePickerRow[], allowEmpty: boolean): ItemErrors {
  const errors: ItemErrors = {};
  const d = describeItem(item, services);
  if (!item.serviceId) {
    if (!allowEmpty) errors.service = "Choose a service, or remove this item.";
    return errors;
  }
  if (item.workerId && item.workerCost !== null && item.workerCost.trim() !== "" && !MONEY.test(item.workerCost.trim())) {
    errors.workerCost = "Enter an amount like 1750 or 1750.50.";
  }
  if (!d.metricType) {
    if (!d.service?.hasLink) return errors;
    const optional = item.channelLink.trim();
    if (!optional && !d.service.linkOptional) errors.channelLink = "Add the link.";
    else if (optional && !safeExternalHref(optional)) errors.channelLink = "Enter a full link, starting with https://";
    return errors;
  }
  const link = item.channelLink.trim();
  if (!link) errors.channelLink = `Add the ${linkFieldFor(d.metricType, d.service?.categoryName).noun} link.`;
  else if (!safeExternalHref(link)) errors.channelLink = "Enter a full link, starting with https://";
  else if (platformOf(d.service?.categoryName) === "youtube") {
    // A wrong YouTube link blocks the item, not just a warning (2026-11-12).
    const problem = youtubeLinkProblem(d.metricType, link);
    if (problem) errors.channelLink = problem;
  }
  if (d.startingClean !== "" && !WHOLE_NUMBER.test(d.startingClean)) errors.currentCount = "Use a whole number (0 or more).";
  if (d.requiredClean === "") errors.requiredCount = `Enter how many ${d.metricUnit} are needed.`;
  else if (!WHOLE_NUMBER.test(d.requiredClean)) errors.requiredCount = "Use a whole number (0 or more).";
  return errors;
}

/**
 * Switching service must not carry stale, service-specific values into the
 * item: counts belong to one metric, so they reset whenever the metric
 * changes; a service with no metric clears everything. The channel link is
 * kept between two growth services because it is the same client channel —
 * which is also what makes "Duplicate with another service" useful.
 */
export function withService(item: DraftItem, nextId: string, services: readonly ServicePickerRow[]): DraftItem {
  const currentMetric = services.find((s) => s.id === item.serviceId)?.metricType ?? null;
  const nextMetric = services.find((s) => s.id === nextId)?.metricType ?? null;
  item = { ...item, workerCost: null, workerCostCurrency: null };
  if (!nextId) return { ...item, serviceId: "" }; // keep the typed values in case another service is picked
  if (!nextMetric) return { ...item, serviceId: nextId, startingCount: "", requiredCount: "" };
  if (nextMetric !== currentMetric) return { ...item, serviceId: nextId, startingCount: "", requiredCount: "" };
  return { ...item, serviceId: nextId };
}
