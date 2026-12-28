"use client";

import { ArrowUpDown, Camera, Search, SlidersHorizontal, X } from "lucide-react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";

import { ActionMenu } from "@/components/ui/action-menu";
import { Input } from "@/components/ui/input";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;

/** Filters that live behind "Filters" — counted on its button so hidden filters are never forgotten. */
const PANEL_KEYS = ["source", "fiverrAccount", "worker", "outsourcedWorker", "service", "category", "screenshots", "pay"] as const;
/** Everything "Clear all" resets. `sort`, `view` and `size` are display choices, not filters, so they stay. */
const ALL_FILTER_KEYS = [...PANEL_KEYS, "q", "status", "overdue", "due", "dueThisWeek", "assigned", "amountMin", "amountMax"];

/** Field chrome matching the New Order page. */
const CONTROL =
  "h-10 rounded-[8px] border border-zinc-200 bg-white px-3 text-sm text-ink shadow-[0_1px_1px_rgba(16,24,40,0.03)] " +
  "hover:border-zinc-300 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10";

/** A bare icon inside the search input. */
const ICON_BUTTON = "relative grid size-7 place-items-center rounded-[6px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

type PickerOption = { id: string; label: string };
/** `group`: the service's category name. */
type ServiceOption = PickerOption & { group?: string };

/**
 * Search with the filter and clear icons inside it, an expandable filters panel,
 * and a sort menu on phones (desktop sorts from the column header). `inline` (the
 * Items tab, which has few filters) puts them beside the search instead. Status is the
 * tab row above, rendered by the page. All represented in the URL (Section 30).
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
  inline = false,
}: {
  /** Worker pay, paid or unpaid: only for those who may see costs. */
  showPay?: boolean;
  /** Desktop: the filters sit in the search row, with no panel to open. */
  inline?: boolean;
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
  categories: readonly PickerOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialSearch);

  const currentQuery = searchParams.toString();
  const panelCount = PANEL_KEYS.filter((key) => searchParams.has(key)).length;
  // Open by default when a hidden filter is already active, so it is visible on arrival.
  const [expanded, setExpanded] = useState(panelCount > 0);

  useEffect(() => {
    // Only a changed search goes back to page 1: arriving on a later page keeps it.
    if (query.trim() === (searchParams.get("q") ?? "")) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(currentQuery);
      const trimmed = query.trim();
      if (trimmed) params.set("q", trimmed);
      else params.delete("q");
      params.delete("page");
      const next = params.toString();
      if (next === currentQuery) return;
      startTransition(() => {
        router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const replaceWith = (params: URLSearchParams) => {
    params.delete("page");
    startTransition(() => {
      const next = params.toString();
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    });
  };

  const update = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams(currentQuery);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    replaceWith(params);
  };
  const setParam = (key: string, value: string) => update({ [key]: value });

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

  const chooseCategory = (value: string) => {
    const name = categories.find((option) => option.id === value)?.label;
    const service = services.find((option) => option.id === get("service"));
    // A service from another category would leave the list empty.
    update({ category: value, ...(name && service && service.group !== name ? { service: undefined } : {}) });
  };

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
    <Chip icon={<Camera className="size-3.5" />} label="Worker requests" pressed={requestsOn} onClick={() => setParam("screenshots", requestsOn ? "" : "1")} />
  ) : null;

  const tabs = showSource ? (
    <Segmented
      label="Source"
      value={source}
      // An External order has no Fiverr account.
      onChange={(value) => update({ source: value, ...(value === "EXTERNAL" ? { fiverrAccount: undefined } : {}) })}
      options={[["FIVERR", "Fiverr"], ["EXTERNAL", "External"]]}
    />
  ) : null;

  const pickers = (
    <>
      <Picker show={fiverrAccounts.length > 0 && source !== "EXTERNAL"} label="Fiverr account" value={get("fiverrAccount")} onChange={(v) => setParam("fiverrAccount", v)}>
        <Options options={fiverrAccounts} />
      </Picker>
      <Picker show={categories.length > 0} label="Category" value={get("category")} onChange={chooseCategory}>
        <Options options={categories} />
      </Picker>
      <Picker show={services.length > 0} label="Service" value={get("service")} onChange={(v) => setParam("service", v)}>
        {[...new Set(serviceChoices.map((service) => service.group ?? ""))].map((group) => (
          <optgroup key={group} label={group}>
            <Options options={serviceChoices.filter((service) => (service.group ?? "") === group)} />
          </optgroup>
        ))}
      </Picker>
      <Picker show={workers.length > 0} label="Employee" value={get("worker")} onChange={(v) => setParam("worker", v)}>
        <Options options={workers} />
      </Picker>
      <Picker show={outsourcedWorkers.length > 0} label="Outsourced worker" value={get("outsourcedWorker")} onChange={(v) => setParam("outsourcedWorker", v)}>
        <Options options={outsourcedWorkers} />
      </Picker>
    </>
  );

  const payTabs = (compact: boolean) =>
    showPay ? (
      <Segmented
        label="Worker pay"
        compact={compact}
        allLabel={compact ? "Any pay" : "All"}
        value={get("pay")}
        onChange={(value) => setParam("pay", value)}
        options={[["unpaid", "Unpaid"], ["paid", "Paid"]]}
      />
    ) : null;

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
        onChange={(event) => setQuery(event.target.value)}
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
      <div className="space-y-5 px-5 py-5">
        {pills ? <div className="flex flex-wrap gap-2">{pills}</div> : null}
        {tabs}
        {payTabs(false)}
        <div className="grid gap-4">{pickers}</div>
        {requests}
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
          inline ? null : (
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
            </button>
          ),
          true,
        )}
        {inline && outsourcedWorkers.length > 0 ? (
          <select
            aria-label="Outsourced worker"
            value={get("outsourcedWorker")}
            onChange={(event) => setParam("outsourcedWorker", event.target.value)}
            className={cn(CONTROL, "h-9 w-48 text-[13px]", get("outsourcedWorker") && "border-indigo-300 bg-indigo-50/40")}
          >
            <option value="">All workers</option>
            <Options options={outsourcedWorkers} />
          </select>
        ) : null}
        {inline ? payTabs(true) : null}
        {pills}
      </div>

      {expanded && !inline ? (
        <div
          id="order-more-filters"
          className="mt-3 animate-fade-up rounded-[10px] border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)] [animation-duration:200ms] motion-reduce:animate-none"
        >
          {tabs || requests ? (
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-100 p-4">
              {tabs}
              {requests}
            </div>
          ) : null}
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{pickers}</div>
        </div>
      ) : null}
    </div>
    </>
  );
}

/** How many filters are on, pinned to the corner of the filter icon. */
function CountBadge({ count }: { count: number }) {
  return (
    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-indigo-600 px-1 text-[9px] font-semibold leading-none text-white">
      {count}
    </span>
  );
}

/** Tabs for a filter with few choices; "All" clears it. */
export function Segmented({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  compact = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
  allLabel?: string;
  /** No visible label, at the height of the search box. */
  compact?: boolean;
}) {
  return (
    <div className={cn("min-w-0", !compact && "space-y-1.5")}>
      {compact ? null : (
        <p aria-hidden="true" className="text-[13px] font-medium text-zinc-800">
          {label}
        </p>
      )}
      <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-[9px] bg-zinc-200/60 p-1 ring-1 ring-inset ring-zinc-200/70">
        {[["", allLabel] as const, ...options].map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(key)}
            className={cn(
              compact ? "h-7 px-3" : "h-8 px-4",
              "whitespace-nowrap rounded-[6px] text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              value === key ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_rgba(16,24,40,0.04)]" : "text-zinc-500 hover:text-zinc-800",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Options({ options }: { options: readonly PickerOption[] }) {
  return options.map((option) => (
    <option key={option.id} value={option.id}>
      {option.label}
    </option>
  ));
}

function Picker({
  label,
  value,
  onChange,
  children,
  show = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  /** False when the actor may not see this list (it is not loaded at all). */
  show?: boolean;
}) {
  if (!show) return null;
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-[13px] font-medium text-zinc-800">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(CONTROL, "w-full", value && "border-indigo-300 bg-indigo-50/40")}
      >
        <option value="">Any</option>
        {children}
      </select>
    </label>
  );
}

/** A toggle above the list. */
function Chip({
  icon,
  label,
  pressed,
  onClick,
  tone = "indigo",
}: {
  icon: ReactNode;
  label: string;
  pressed: boolean;
  onClick: () => void;
  tone?: "indigo" | "red";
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
      )}
    >
      <span aria-hidden="true" className={cn(pressed ? "" : "text-zinc-400")}>
        {icon}
      </span>
      {label}
    </button>
  );
}
