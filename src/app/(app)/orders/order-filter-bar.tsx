"use client";

import { ArrowUpDown, Camera, Globe, Layers, LayoutGrid, Lock, Search, SlidersHorizontal, Sparkles, Store, TriangleAlert, UserRound, UsersRound, X } from "lucide-react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";

import { FiverrIcon } from "@/components/brand/fiverr-icon";
import { CategoryThumb } from "@/components/catalog/category-thumb";
import { CONTROL, CountBadge, ICON_BUTTON } from "@/components/filters/filter-controls";
import { FilterDropdown } from "@/components/filters/filter-dropdown";
import { ActionMenu } from "@/components/ui/action-menu";
import { Input } from "@/components/ui/input";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import type { ServiceMetricType } from "@/generated/prisma/client";
import { ALERT_LEVEL_LABELS, ALERT_LEVELS, type AlertFilter } from "@/lib/orders/alert-rules";
import { ALERT_TONE } from "@/lib/orders/alert-tone";
import { cn } from "@/lib/utils";
import { AnyIcon, Avatar, ServiceIcon } from "./filter-icons";

const DEBOUNCE_MS = 300;

/** Filters that live behind "Filters" — counted on its button so hidden filters are never forgotten. */
const PANEL_KEYS = ["source", "fiverrAccount", "worker", "outsourcedWorker", "service", "category", "screenshots", "pay", "alert", "alertLevel", "alertAudience"] as const;
/** Everything "Clear all" resets. `sort`, `view` and `size` are display choices, not filters, so they stay. */
const ALL_FILTER_KEYS = [...PANEL_KEYS, "q", "status", "overdue", "due", "dueThisWeek", "assigned", "amountMin", "amountMax"];

type PickerOption = { id: string; label: string };
type CategoryOption = PickerOption & { imageUrl?: string | null };
/** `group`: the service's category name; `metric`: what it counts, for its icon. */
type ServiceOption = PickerOption & { group?: string; metric?: ServiceMetricType | null };

const FIELD_LABEL = "text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500";
const RAISED = "shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-6px_rgba(16,24,40,0.14)]";

/**
 * Search with the filter and clear icons inside it, an expandable filters panel,
 * and a sort menu on phones (desktop sorts from the column header). The Orders and
 * Items views share it. Status is the tab row above, rendered by the page. All
 * represented in the URL (Section 30).
 */
export function OrderFilterBar({
  initialSearch,
  fiverrAccounts = [],
  workers,
  outsourcedWorkers,
  services,
  categories,
  showSource = true,
  showRequests = false,
  showSort = false,
  showPay = false,
  showAlerts = false,
}: {
  /** Worker pay, paid or unpaid: only for those who may see costs. */
  showPay?: boolean;
  /** Open alerts: the team's filter (2027-01-02). */
  showAlerts?: boolean;
  /** The phone sort menu: order date or deadline (2026-12-25). */
  showSort?: boolean;
  initialSearch: string;
  /** False for workers: an order's source is not theirs to see (2026-11-03). */
  showSource?: boolean;
  /** The team's "Screenshots requested" quick filter (2026-11-11). */
  showRequests?: boolean;
  /** Admins and employees only (2026-11-15); empty for anyone else. */
  fiverrAccounts?: readonly PickerOption[];
  workers: readonly PickerOption[];
  outsourcedWorkers: readonly PickerOption[];
  services: readonly ServiceOption[];
  categories: readonly CategoryOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialSearch);
  /** Typed but not yet in the address; null once it is, or once it is cleared. */
  const [unsent, setUnsent] = useState<string | null>(null);

  const currentQuery = searchParams.toString();
  const panelCount = PANEL_KEYS.filter((key) => searchParams.has(key)).length;
  // Open by default when a hidden filter is already active, so it is visible on arrival.
  const [expanded, setExpanded] = useState(panelCount > 0);

  const replaceWith = (params: URLSearchParams) => {
    // Cancels a search still waiting, which would write the old filters back.
    setUnsent(null);
    params.delete("page");
    startTransition(() => {
      const next = params.toString();
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    });
  };

  const update = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams(currentQuery);
    // A search typed a moment ago goes along.
    const typed = unsent === null ? {} : { q: unsent.trim() };
    for (const [key, value] of Object.entries({ ...typed, ...changes })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    replaceWith(params);
  };
  const setParam = (key: string, value: string) => update({ [key]: value });

  useEffect(() => {
    // Only a changed search goes back to page 1: arriving on a later page keeps it.
    if (unsent === null || unsent.trim() === (searchParams.get("q") ?? "")) return;
    const timer = setTimeout(() => update({}), DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsent]);

  const clearAll = () => {
    const params = new URLSearchParams(currentQuery);
    for (const key of ALL_FILTER_KEYS) params.delete(key);
    setQuery("");
    replaceWith(params);
  };

  const get = (key: string) => searchParams.get(key) ?? "";
  const overdueOn = get("overdue") === "1" || get("due") === "overdue";
  const dueThisWeekOn = get("dueThisWeek") === "1";
  const requestsOn = get("screenshots") === "1";
  const anyFilter = ALL_FILTER_KEYS.some((key) => searchParams.has(key));
  const sheetCount = ALL_FILTER_KEYS.filter((key) => key !== "q" && key !== "status" && key !== "due" && searchParams.has(key)).length + (get("due") === "overdue" && !searchParams.has("overdue") ? 1 : 0);
  // Phones: filters live in a bottom sheet (2026-11-11).
  const [sheetOpen, setSheetOpen] = useState(false);

  const source = get("source");
  const category = categories.find((option) => option.id === get("category"));
  const serviceChoices = category ? services.filter((service) => service.group === category.label) : services;
  const logoOf = (group: string) => categories.find((option) => option.label === group)?.imageUrl ?? null;
  // Offered once a category is picked. A service already in the address keeps its dropdown, so the list is never unexplained.
  const serviceFilter =
    serviceChoices.length > 0 && (category || get("service")) ? (
      <div className="min-w-full flex-[2] sm:min-w-44">
        <FilterDropdown
          grid
          label="Service"
          anyLabel="Any service"
          anyIcon={category ? <CategoryThumb name={category.label} imageUrl={category.imageUrl ?? null} size={32} className="rounded-[9px]" /> : <AnyIcon icon={Sparkles} />}
          heading={
            category ? (
              <>
                <CategoryThumb name={category.label} imageUrl={category.imageUrl ?? null} size={20} className="rounded-[6px]" />
                {category.label} services
                <span className="rounded-full bg-zinc-100 px-1.5 text-[11px] text-zinc-500">{serviceChoices.length}</span>
              </>
            ) : null
          }
          options={serviceChoices.map((service) => ({
            id: service.id,
            label: service.label,
            icon: <ServiceIcon metric={service.metric} category={service.group ?? ""} imageUrl={logoOf(service.group ?? "")} />,
          }))}
          value={get("service")}
          onChange={(v) => setParam("service", v)}
        />
      </div>
    ) : null;

  // The services belong to the category, so another category starts with any service.
  const chooseCategory = (value: string) => update({ category: value, ...(value !== get("category") ? { service: undefined } : {}) });

  const sort = get("sort");
  const sortChoice = (value: string, label: string) => ({ label, checked: sort === value, onSelect: () => setParam("sort", value) });

  /**
   * The dashboard links to these. They have no control of their own, so each
   * appears only while on: a filtered list is never unexplained.
   */
  const unassignedOn = get("assigned") === "0";
  const pills =
    overdueOn || dueThisWeekOn || unassignedOn ? (
      <>
        {overdueOn ? <Chip icon={<X className="size-3.5" />} label="Overdue" pressed tone="red" onClick={() => update({ overdue: undefined, due: undefined })} /> : null}
        {dueThisWeekOn ? <Chip icon={<X className="size-3.5" />} label="Due this week" pressed onClick={() => setParam("dueThisWeek", "")} /> : null}
        {unassignedOn ? <Chip icon={<X className="size-3.5" />} label="Unassigned" pressed onClick={() => setParam("assigned", "")} /> : null}
      </>
    ) : null;

  const requests = showRequests ? (
    <Chip
      icon={<Camera className="size-4" />}
      label="Worker requests"
      pressed={requestsOn}
      onClick={() => setParam("screenshots", requestsOn ? "" : "1")}
      className={cn("h-12 grow justify-center rounded-[12px] md:h-12", RAISED)}
    />
  ) : null;

  const sourceTabs = showSource ? (
    <Segmented
      label="Source"
      hideLabel
      iconOnly
      value={source}
      // An External order has no Fiverr account.
      onChange={(value) => update({ source: value, ...(value === "EXTERNAL" ? { fiverrAccount: undefined } : {}) })}
      allIcon={<Layers />}
      options={[["FIVERR", "Fiverr", <FiverrIcon key="fiverr" />], ["EXTERNAL", "External", <Globe key="external" />]]}
      className="min-h-12 grow"
    />
  ) : null;

  const categoryTabs = categories.length > 0 ? <CategoryTabs categories={categories} value={get("category")} onChange={chooseCategory} /> : null;

  const dropdown = (key: string, label: string, anyLabel: string, icon: typeof Store, options: readonly PickerOption[], disabled = false) =>
    options.length > 0 ? (
      <div className="min-w-full flex-1 sm:min-w-44">
        <FilterDropdown
          label={label}
          anyLabel={anyLabel}
          anyIcon={<AnyIcon icon={icon} />}
          options={options.map((option) => ({ id: option.id, label: option.label, icon: <Avatar name={option.label} /> }))}
          value={get(key)}
          onChange={(v) => setParam(key, v)}
          disabled={disabled}
        />
      </div>
    ) : null;
  // Fiverr account comes first (owner request, 2027-01-02); greyed for External rather than removed, so nothing jumps.
  const fiverrPicker = dropdown("fiverrAccount", "Fiverr account", "Any account", Store, fiverrAccounts, source === "EXTERNAL");
  const employeePicker = dropdown("worker", "Employee", "Anyone", UserRound, workers);
  const outsourcedPicker = dropdown("outsourcedWorker", "Outsourced worker", "Anyone", UsersRound, outsourcedWorkers);

  const alertsOn = get("alert") === "1";
  // Switching either way starts with no level or audience picked.
  const alertSwitch = showAlerts ? (
    <AlertSwitch
      checked={alertsOn}
      onChange={(on) => update({ alert: on ? "1" : undefined, alertLevel: undefined, alertAudience: undefined })}
      icon={<TriangleAlert aria-hidden="true" className={cn("size-4", alertsOn ? "text-amber-600" : "text-zinc-400")} />}
      className={cn("h-12 grow justify-center rounded-[12px] border px-4", RAISED, alertsOn ? "border-amber-300 bg-amber-50" : "border-zinc-200 bg-white hover:border-indigo-300")}
    />
  ) : null;

  const payTabs = showPay ? (
    <Segmented label="Worker pay" hideLabel value={get("pay")} onChange={(value) => setParam("pay", value)} options={[["unpaid", "Unpaid"], ["paid", "Paid"]]} className="min-h-12 grow" />
  ) : null;

  // Every control grows, so a line is always filled whatever the width (owner request, 2027-01-02).
  const body = (
    <>
      {fiverrPicker || employeePicker || outsourcedPicker ? (
        <div className="flex flex-wrap gap-2">
          {fiverrPicker}
          {employeePicker}
          {outsourcedPicker}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {sourceTabs}
        {categoryTabs}
        {serviceFilter}
        {payTabs}
        {requests}
        {alertSwitch}
      </div>
      {showAlerts && alertsOn ? (
        <div className="rounded-[12px] border border-amber-300 bg-amber-50 p-1.5">
          <AlertFilterOptions
            value={{ level: (get("alertLevel") || undefined) as AlertFilter["level"], audience: (get("alertAudience") || undefined) as AlertFilter["audience"] }}
            onChange={(next) => update({ alertLevel: next.level, alertAudience: next.audience })}
          />
        </div>
      ) : null}
    </>
  );

  /** The search input with clear and filter icons at its right end. */
  const searchBox = (id: string, filterButton: ReactNode, compact = false) => (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
      <label htmlFor={id} className="sr-only">
        Search orders, customers, links…
      </label>
      <Input
        id={id}
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setUnsent(event.target.value);
        }}
        placeholder={compact ? "Search orders, customers, links…" : "Search orders…"}
        // The browser's own clear cross would sit beside ours.
        className={cn(CONTROL, "w-full pl-9 pr-20 [&::-webkit-search-cancel-button]:hidden", compact ? "h-9 text-[13px]" : "h-11")}
      />
      <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
        {anyFilter || query ? (
          <button type="button" onClick={clearAll} aria-label="Clear search and filters" title="Clear" className={cn(ICON_BUTTON, "text-zinc-400 hover:text-zinc-900")}>
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        {filterButton}
      </div>
    </div>
  );

  return (
    <>
    <div className="space-y-2 md:hidden" aria-busy={isPending}>
      <div className="flex items-center gap-2">
        {searchBox(
          "order-search-mobile",
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-label={sheetCount > 0 ? `Filter, ${sheetCount} on` : "Filter"}
            className={cn(ICON_BUTTON, "size-9", sheetCount > 0 ? "text-indigo-600" : "text-zinc-500")}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            {sheetCount > 0 ? <CountBadge count={sheetCount} /> : null}
          </button>,
        )}
        {showSort ? (
          <ActionMenu
            label="Sort orders"
            icon={ArrowUpDown}
            buttonClassName={cn("size-11 rounded-[10px] border", sort ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-zinc-200 bg-white text-zinc-700")}
            items={[
              sortChoice("", "Default order"),
              "separator",
              sortChoice("-date", "Order date: newest first"),
              sortChoice("date", "Order date: oldest first"),
              "separator",
              sortChoice("deadline", "Deadline: soonest first"),
              sortChoice("-deadline", "Deadline: latest first"),
            ]}
          />
        ) : null}
      </div>
      {pills ? <div className="flex flex-wrap gap-2">{pills}</div> : null}
    </div>

    <Modal open={sheetOpen} onClose={() => setSheetOpen(false)} labelledBy="order-filter-sheet-title" className={SHEET_CLASS}>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-100 bg-white px-5 py-4">
        <span aria-hidden="true" className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-zinc-200" />
        <h2 id="order-filter-sheet-title" className="text-[15px] font-semibold text-zinc-900">
          Filters
        </h2>
        <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close filters" className="grid size-9 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="space-y-2 bg-zinc-50 px-4 py-4">
        {pills ? <div className="flex flex-wrap gap-2">{pills}</div> : null}
        {body}
      </div>
      <div className="sticky bottom-0 flex items-center gap-3 border-t border-zinc-100 bg-white px-5 py-4">
        <button type="button" onClick={clearAll} disabled={!anyFilter} className="h-11 rounded-[10px] px-4 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40">
          Clear all
        </button>
        <button
          type="button"
          onClick={() => setSheetOpen(false)}
          className="h-11 flex-1 rounded-[10px] bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          {isPending ? "Updating…" : "Show results"}
        </button>
      </div>
    </Modal>

    <div className="hidden md:block" aria-busy={isPending}>
      {/* One row (owner request, 2026-12-24): search, with the filters behind the icon inside it. */}
      <div className="flex flex-wrap items-center gap-2">
        {searchBox(
          "order-search",
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-expanded={expanded}
            aria-controls="order-more-filters"
            aria-label={panelCount > 0 ? `Filters, ${panelCount} on` : "Filters"}
            title="Filters"
            className={cn(ICON_BUTTON, expanded || panelCount > 0 ? "text-indigo-600" : "text-zinc-500 hover:text-zinc-900")}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            {panelCount > 0 ? <CountBadge count={panelCount} /> : null}
          </button>,
          true,
        )}
        {pills}
      </div>

      {expanded ? (
        <div
          id="order-more-filters"
          className="relative z-[15] mt-2 animate-fade-up space-y-2 rounded-[14px] border border-zinc-200 bg-zinc-50 p-2 shadow-[0_1px_3px_rgba(16,24,40,0.08),0_16px_40px_-20px_rgba(16,24,40,0.28)] [animation-duration:200ms] motion-reduce:animate-none"
        >
          {body}
        </div>
      ) : null}
    </div>
    </>
  );
}

/** The category filter as tabs of logos (owner request, 2027-01-02); each name shows on hover and to screen readers. */
function CategoryTabs({ categories, value, onChange }: { categories: readonly CategoryOption[]; value: string; onChange: (value: string) => void }) {
  const tile = (on: boolean) =>
    cn(
      "grid min-w-9 flex-1 place-items-center rounded-[8px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
      on ? "bg-indigo-50 text-indigo-700 ring-2 ring-inset ring-indigo-500" : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900",
    );
  return (
    <div role="group" aria-label="Category" className={cn("flex min-h-12 grow-[2] gap-1 rounded-[12px] border border-zinc-200 bg-white p-1", RAISED)}>
      <button type="button" aria-label="All" title="All categories" aria-pressed={!value} onClick={() => onChange("")} className={tile(!value)}>
        <LayoutGrid aria-hidden="true" className="size-[18px]" />
      </button>
      {categories.map((category) => (
        <button key={category.id} type="button" aria-label={category.label} title={category.label} aria-pressed={value === category.id} onClick={() => onChange(category.id)} className={tile(value === category.id)}>
          <CategoryThumb name={category.label} imageUrl={category.imageUrl ?? null} size={24} className="rounded-[7px] bg-transparent ring-0 mix-blend-multiply" />
        </button>
      ))}
    </div>
  );
}

/** On: only what has an open alert. Its own filters appear below (owner request, 2027-01-02). */
export function AlertSwitch({ checked, onChange, icon, className }: { checked: boolean; onChange: (checked: boolean) => void; icon?: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex h-9 items-center gap-2.5 whitespace-nowrap rounded-[6px] text-[13px] font-medium text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500", className)}
    >
      {icon}
      Open alerts only
      <span aria-hidden="true" className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-indigo-600" : "bg-zinc-300")}>
        <span className={cn("absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

/** What the switched-on alert filter can be narrowed by: one line of tabs, stacked when narrow. */
export function AlertFilterOptions({ value, onChange }: { value: AlertFilter; onChange: (value: AlertFilter) => void }) {
  return (
    <div role="group" aria-label="Alert filters" className="flex flex-wrap gap-1.5">
      <Segmented
        label="Alert level"
        hideLabel
        allLabel="Any level"
        value={value.level ?? ""}
        onChange={(level) => onChange({ ...value, level: (level || undefined) as AlertFilter["level"] })}
        options={ALERT_LEVELS.map((level) => {
          const { icon: Icon, mark } = ALERT_TONE[level];
          return [level, ALERT_LEVEL_LABELS[level], <Icon key={level} aria-hidden="true" className={mark} />] as const;
        })}
        className="min-w-full flex-1 sm:min-w-[20rem]"
      />
      <Segmented
        label="Shown to"
        hideLabel
        allLabel="Any audience"
        value={value.audience ?? ""}
        onChange={(audience) => onChange({ ...value, audience: (audience || undefined) as AlertFilter["audience"] })}
        options={[["INTERNAL", "Internal only", <Lock key="internal" aria-hidden="true" />], ["ALL", "Workers too", <UsersRound key="all" aria-hidden="true" />]]}
        className="min-w-full flex-1 sm:min-w-[20rem]"
      />
    </div>
  );
}

/** Tabs for a filter with few choices; "All" clears it. With `iconOnly`, each name shows on hover and to screen readers. */
export function Segmented({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  allIcon,
  iconOnly = false,
  hideLabel = false,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Value, name and, optionally, icon. */
  options: readonly (readonly [string, string, ReactNode?])[];
  allLabel?: string;
  allIcon?: ReactNode;
  iconOnly?: boolean;
  /** For where the choices explain themselves. */
  hideLabel?: boolean;
  /** For the track of tabs. */
  className?: string;
}) {
  const choices: readonly (readonly [string, string, ReactNode?])[] = [["", allLabel, allIcon], ...options];
  const track = (
    <div role="group" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-[12px] border border-zinc-200 bg-white p-1", RAISED, className)}>
      {choices.map(([key, text, icon]) => (
        <button
          key={key}
          type="button"
          aria-label={iconOnly ? text : undefined}
          title={iconOnly ? text : undefined}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn(
            "inline-flex min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 text-[13px] font-semibold transition [&_svg]:shrink-0",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
            iconOnly ? "min-w-9 [&_svg]:size-[18px]" : "sm:px-3 [&_svg]:size-3.5",
            value !== key
              ? "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              : iconOnly
                ? "bg-indigo-50 text-indigo-700 ring-2 ring-inset ring-indigo-500"
                : "bg-indigo-600 text-white shadow-[0_4px_10px_-3px_rgba(79,70,229,0.6)] [&_svg]:text-white",
          )}
        >
          {icon}
          {iconOnly ? null : text}
        </button>
      ))}
    </div>
  );
  if (hideLabel) return track;
  return (
    <div className="min-w-0 space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL}>
        {label}
      </p>
      {track}
    </div>
  );
}

/** A toggle above the list. */
function Chip({
  icon,
  label,
  pressed,
  onClick,
  tone = "indigo",
  className,
}: {
  icon: ReactNode;
  label: string;
  pressed: boolean;
  onClick: () => void;
  tone?: "indigo" | "red";
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition md:h-9",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/15",
        pressed
          ? tone === "red"
            ? "border-red-200 bg-red-50 text-red-700"
            : "border-indigo-200 bg-indigo-50 text-indigo-700"
          : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900",
        className,
      )}
    >
      <span aria-hidden="true" className={cn(pressed ? "" : "text-zinc-400")}>
        {icon}
      </span>
      {label}
    </button>
  );
}
