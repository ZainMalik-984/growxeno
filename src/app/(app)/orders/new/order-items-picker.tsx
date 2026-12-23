"use client";

import { ArrowRight, Check, Copy, UserRound, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { CategoryThumb } from "@/components/catalog/category-thumb";
import { YoutubeLinkPreview } from "@/components/catalog/youtube-link-preview";
import { WorkloadHint } from "@/components/orders/workload";
import { Input, Select } from "@/components/ui/input";
import { linkFieldFor } from "@/lib/services/link-field";
import { METRIC_CURRENT_LABELS, METRIC_TARGET_LABELS, SERVICE_METRIC_TYPE_LABELS } from "@/lib/services/metric-type";
import type { ServicePickerRow } from "@/lib/services/queries";
import { cn } from "@/lib/utils";
import {
  type AssignableWorker,
  type DraftItem,
  type ItemErrors,
  type ItemFieldKey,
  describeItem,
  draftCost,
  formatCount,
  itemFieldId,
} from "./order-item-editor";

/**
 * The order's items (owner request, 2026-12-24): pick a category from its logo
 * tabs, tick the services wanted (several at once), and each one becomes a
 * small card in a row — the category image and service name on top, then the
 * current and needed counts, then who it goes to.
 *
 * The cards are the same `DraftItem`s the form always held, so validation, the
 * worker cost rule and the create flow are unchanged.
 */

const COST_CURRENCIES = ["PKR", "USD"] as const;

/** Compact inputs for the cards. */
const MINI_INPUT = "h-9 rounded-[8px] border-zinc-200 bg-white px-2.5 text-[13px] focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 aria-[invalid=true]:border-red-400";

export function OrderItemsPicker({
  items,
  services,
  errors,
  workers,
  deadlineSet,
  onToggleService,
  onDuplicate,
  onChange,
  onRemove,
  onLinkProblem,
}: {
  items: readonly DraftItem[];
  services: readonly ServicePickerRow[];
  errors: Record<string, ItemErrors>;
  workers?: readonly AssignableWorker[];
  deadlineSet: boolean;
  /** Tick or untick a service: adds an item for it, or removes the items it has. */
  onToggleService: (serviceId: string) => void;
  /** Another item of the same service (a second channel, say). */
  onDuplicate: (item: DraftItem) => void;
  onChange: (next: DraftItem, touched: ItemFieldKey[]) => void;
  onRemove: (key: string) => void;
  onLinkProblem: (key: string, problem: string | null) => void;
}) {
  const categories = useMemo(() => {
    const map = new Map<string, { name: string; imageUrl: string | null; services: ServicePickerRow[] }>();
    for (const service of services) {
      const entry = map.get(service.categoryName) ?? { name: service.categoryName, imageUrl: service.categoryImageUrl, services: [] };
      entry.services.push(service);
      map.set(service.categoryName, entry);
    }
    return [...map.values()];
  }, [services]);

  const [chosen, setChosen] = useState<string | null>(null);
  const active = categories.find((c) => c.name === chosen) ?? categories[0] ?? null;

  const countIn = (categoryName: string) => items.filter((i) => services.find((s) => s.id === i.serviceId)?.categoryName === categoryName).length;
  const selectedIds = new Set(items.map((i) => i.serviceId));
  const cards = items.filter((item) => item.serviceId);

  if (categories.length === 0) {
    return <p className="rounded-[10px] bg-zinc-50 px-3 py-4 text-center text-[13px] text-zinc-500 ring-1 ring-inset ring-zinc-200/70">No services yet. Add some in Services first.</p>;
  }

  return (
    <div className="space-y-3">
      {/* 1. Category: logo tabs */}
      <div role="tablist" aria-label="Service category" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        {categories.map((category) => {
          const isActive = category.name === active?.name;
          const count = countIn(category.name);
          return (
            <button
              key={category.name}
              type="button"
              role="tab"
              id={`item-cat-${category.name}`}
              aria-selected={isActive}
              aria-controls="item-services-panel"
              onClick={() => setChosen(category.name)}
              className={cn(
                "relative flex shrink-0 items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-[13px] font-medium transition",
                isActive ? "border-indigo-300 bg-indigo-50 text-indigo-900 shadow-[0_1px_2px_rgba(79,70,229,0.12)]" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50",
              )}
            >
              <CategoryThumb name={category.name} imageUrl={category.imageUrl} size={26} className="rounded-[7px]" />
              {category.name}
              {count > 0 ? (
                <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-indigo-600 px-1 text-[10px] font-semibold text-white tabular-nums">{count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* 2. Services of that category: tick several */}
      {active ? (
        <div id="item-services-panel" role="tabpanel" aria-labelledby={`item-cat-${active.name}`} className="flex flex-wrap gap-1.5">
          {active.services.map((service) => {
            const on = selectedIds.has(service.id);
            return (
              <button
                key={service.id}
                type="button"
                aria-pressed={on}
                onClick={() => onToggleService(service.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition",
                  on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50",
                )}
              >
                {on ? <Check aria-hidden="true" className="size-3.5 text-emerald-600" /> : null}
                {service.name}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* 3. One card per chosen service, side by side */}
      {cards.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 2xl:grid-cols-3">
          {cards.map((item) => (
            <li key={item.key} className="min-w-0">
              <ItemCard
                item={item}
                services={services}
                errors={errors[item.key] ?? {}}
                workers={workers}
                deadlineSet={deadlineSet}
                onChange={onChange}
                onDuplicate={() => onDuplicate(item)}
                onRemove={() => onRemove(item.key)}
                onLinkProblem={(problem) => onLinkProblem(item.key, problem)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[10px] border border-dashed border-zinc-300 px-3 py-4 text-center text-[13px] text-zinc-500">
          Pick a category, then tick the services. You can also add items later.
        </p>
      )}
    </div>
  );
}

function MiniField({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={htmlFor} className="block truncate text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-[11px] font-medium text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ItemCard({
  item,
  services,
  errors,
  workers,
  deadlineSet,
  onChange,
  onDuplicate,
  onRemove,
  onLinkProblem,
}: {
  item: DraftItem;
  services: readonly ServicePickerRow[];
  errors: ItemErrors;
  workers?: readonly AssignableWorker[];
  deadlineSet: boolean;
  onChange: (next: DraftItem, touched: ItemFieldKey[]) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onLinkProblem: (problem: string | null) => void;
}) {
  const d = describeItem(item, services);
  const service = d.service;
  const id = (field: ItemFieldKey) => itemFieldId(item.key, field);
  const link = d.metricType ? linkFieldFor(d.metricType, service?.categoryName) : { label: "Link", placeholder: "https://…", noun: "link" };
  const showLink = Boolean(d.metricType) || Boolean(service?.hasLink);
  const linkLabel = d.metricType ? link.label : service?.linkOptional ? "Link (optional)" : "Link";
  const worker = workers?.find((w) => w.id === item.workerId) ?? null;
  const cost = workers ? draftCost(item, services, workers) : null;
  const eligible = workers?.filter((w) => w.rates.some((r) => r.serviceId === item.serviceId)) ?? [];

  if (!service) return null;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[12px] border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      {/* Top: category image and service name */}
      <div className="flex items-center gap-2.5 border-b border-zinc-100 bg-zinc-50/60 px-3 py-2.5">
        <CategoryThumb name={service.categoryName} imageUrl={service.categoryImageUrl} size={34} className="rounded-[9px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold leading-tight text-zinc-900">{service.name}</p>
          <p className="truncate text-[11px] text-zinc-500">
            {service.categoryName}
            {service.basePrice ? ` · ${service.basePrice} ${service.currency}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onDuplicate}
          aria-label={`Add another ${service.name} item`}
          title="Add another of this service (a second link)"
          className="grid size-7 shrink-0 place-items-center rounded-[7px] text-zinc-400 transition hover:bg-white hover:text-zinc-700"
        >
          <Copy aria-hidden="true" className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${service.name}`}
          className="grid size-7 shrink-0 place-items-center rounded-[7px] text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 p-3">
        {showLink ? (
          <MiniField label={linkLabel} htmlFor={id("channelLink")} error={errors.channelLink}>
            <Input
              id={id("channelLink")}
              className={MINI_INPUT}
              type="url"
              placeholder={link.placeholder}
              value={item.channelLink}
              aria-invalid={Boolean(errors.channelLink) || undefined}
              aria-describedby={errors.channelLink ? `${id("channelLink")}-error` : undefined}
              onChange={(event) => onChange({ ...item, channelLink: event.target.value }, ["channelLink"])}
            />
            {d.metricType ? (
              <YoutubeLinkPreview
                url={item.channelLink}
                serviceId={item.serviceId}
                metricType={d.metricType}
                categoryName={service.categoryName}
                currentValue={item.startingCount}
                onUseValue={(value) => onChange({ ...item, startingCount: String(value) }, ["currentCount"])}
                onProblem={onLinkProblem}
                onReplaceLink={(url) => onChange({ ...item, channelLink: url }, ["channelLink"])}
                quiet={Boolean(errors.channelLink)}
              />
            ) : null}
          </MiniField>
        ) : null}

        {d.metricType ? (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <MiniField label={`Current ${SERVICE_METRIC_TYPE_LABELS[d.metricType].toLowerCase()}`} htmlFor={id("currentCount")} error={errors.currentCount}>
                <Input
                  id={id("currentCount")}
                  className={cn(MINI_INPUT, "tabular-nums")}
                  inputMode="numeric"
                  placeholder="0"
                  title={METRIC_CURRENT_LABELS[d.metricType]}
                  value={item.startingCount}
                  aria-invalid={Boolean(errors.currentCount) || undefined}
                  aria-describedby={errors.currentCount ? `${id("currentCount")}-error` : undefined}
                  onChange={(event) => onChange({ ...item, startingCount: event.target.value }, ["currentCount"])}
                />
              </MiniField>
              <MiniField label="Need" htmlFor={id("requiredCount")} error={errors.requiredCount}>
                <Input
                  id={id("requiredCount")}
                  className={cn(MINI_INPUT, "tabular-nums")}
                  inputMode="numeric"
                  placeholder="e.g. 1000"
                  title={`${METRIC_TARGET_LABELS[d.metricType]} (how many more the customer wants)`}
                  value={item.requiredCount}
                  aria-invalid={Boolean(errors.requiredCount) || undefined}
                  aria-describedby={errors.requiredCount ? `${id("requiredCount")}-error` : undefined}
                  onChange={(event) => onChange({ ...item, requiredCount: event.target.value }, ["requiredCount"])}
                />
              </MiniField>
            </div>
            <p aria-live="polite" className={cn("flex items-center gap-1.5 text-[11px] tabular-nums", d.targetValue !== null ? "text-emerald-700" : "text-zinc-400")}>
              {d.targetValue !== null ? (
                <>
                  {formatCount(d.startingValue)}
                  <ArrowRight aria-hidden="true" className="size-3" />
                  <span className="font-semibold">
                    {formatCount(d.targetValue)} {d.metricUnit}
                  </span>
                  <span className="text-emerald-600/80">(+{formatCount(d.requiredValue ?? 0)})</span>
                </>
              ) : (
                "Enter how many more are needed."
              )}
            </p>
          </div>
        ) : null}

        {!showLink && !d.metricType ? <p className="text-[12px] text-zinc-500">Nothing else needed for this service.</p> : null}
      </div>

      {workers ? (
        <div className="space-y-2 border-t border-zinc-100 bg-zinc-50/40 p-3">
          <MiniField label="Assign" htmlFor={`order-item-${item.key}-worker`}>
            <div className="relative">
              <UserRound aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
              <Select
                id={`order-item-${item.key}-worker`}
                className={cn(MINI_INPUT, "pl-8")}
                value={item.workerId}
                disabled={workers.length === 0}
                onChange={(event) => onChange({ ...item, workerId: event.target.value, workerCost: null, workerCostCurrency: null }, ["workerCost"])}
              >
                <option value="">{workers.length === 0 ? "No outsourced workers yet" : "Not assigned yet"}</option>
                {eligible.map((w) => {
                  const rate = w.rates.find((r) => r.serviceId === item.serviceId)!;
                  const load = w.workload.active === 0 ? "free" : `${w.workload.active} active`;
                  return (
                    <option key={w.id} value={w.id}>
                      {`${w.name} · ${rate.rate} ${rate.currency}/${d.metricType ? "unit" : "item"} · ${load}`}
                    </option>
                  );
                })}
              </Select>
            </div>
          </MiniField>

          {worker ? (
            <p className="text-[11px] text-zinc-500">
              <WorkloadHint workload={worker.workload} metricType={d.metricType} />
            </p>
          ) : null}

          {worker && cost ? (
            <MiniField label="Cost" htmlFor={id("workerCost")} error={errors.workerCost}>
              <div className="flex gap-1.5">
                <Input
                  id={id("workerCost")}
                  className={cn(MINI_INPUT, "min-w-0 flex-1 tabular-nums")}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={cost.cost}
                  aria-invalid={Boolean(errors.workerCost) || undefined}
                  aria-describedby={errors.workerCost ? `${id("workerCost")}-error` : undefined}
                  onChange={(event) => onChange({ ...item, workerCost: event.target.value, workerCostCurrency: cost.currency }, ["workerCost"])}
                />
                <Select
                  aria-label="Cost currency"
                  className={cn(MINI_INPUT, "w-[76px] shrink-0")}
                  value={cost.currency}
                  onChange={(event) => onChange({ ...item, workerCost: cost.cost, workerCostCurrency: event.target.value }, ["workerCost"])}
                >
                  {COST_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </div>
              {!deadlineSet ? (
                <span className="mt-1 block text-[11px] text-amber-700">Set the order deadline above to assign.</span>
              ) : !cost.hasRate ? (
                <span className="mt-1 block text-[11px] text-zinc-500">No rate set. Enter what they&apos;re paid.</span>
              ) : null}
            </MiniField>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
