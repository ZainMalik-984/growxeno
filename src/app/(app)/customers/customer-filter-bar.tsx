"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { DateRangePill } from "@/components/filters/date-range-pill";
import { CONTROL, FilterPill } from "@/components/filters/filter-controls";
import { Input } from "@/components/ui/input";
import {
  ADDED_LABELS,
  ADDED_PRESETS,
  CONTACT,
  CONTACT_LABELS,
  LAST_ORDER,
  LAST_ORDER_LABELS,
  ORDER_ACTIVITY,
  ORDER_ACTIVITY_LABELS,
} from "@/lib/customers/filters";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;

/** `added` is a quick choice of creation date, or "custom" with the range in `from`/`to`. */
const FILTER_KEYS = ["orders", "lastOrder", "added", "from", "to", "type", "contact"] as const;

const choices = <K extends string>(keys: readonly K[], labels: Record<K, string>) => keys.map((key) => [key, labels[key]] as const);

const FILTERS = [
  { key: "orders", name: "Orders", options: choices(ORDER_ACTIVITY, ORDER_ACTIVITY_LABELS) },
  { key: "lastOrder", name: "Last order", options: choices(LAST_ORDER, LAST_ORDER_LABELS) },
  { key: "type", name: "Type", options: [["INDIVIDUAL", "Individual"], ["COMPANY", "Company"]] },
  { key: "contact", name: "Contact", options: choices(CONTACT, CONTACT_LABELS) },
] as const;

/** A search box and a row of filter pills, wrapping on narrow screens. All held in the URL. */
export function CustomerFilterBar({ initialSearch }: { initialSearch: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialSearch);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const anyFilter = searchParams.has("q") || FILTER_KEYS.some((key) => searchParams.has(key));

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Writes the search box and any changed filters to the URL, back on page 1. */
  const apply = (changes: Record<string, string>, search = query) => {
    clearTimeout(timer.current);
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries({ ...changes, q: search.trim() })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const next = params.toString();
    startTransition(() => router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false }));
  };

  const type = (value: string) => {
    setQuery(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({}, value), DEBOUNCE_MS);
  };

  const clearAll = () => {
    setQuery("");
    apply(Object.fromEntries(FILTER_KEYS.map((key) => [key, ""])), "");
  };

  const get = (key: string) => searchParams.get(key) ?? "";

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" aria-busy={isPending}>
      <div className="relative w-full md:w-60">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <label htmlFor="customer-search" className="sr-only">
          Search customers by name or email
        </label>
        <Input
          id="customer-search"
          type="search"
          value={query}
          onChange={(event) => type(event.target.value)}
          placeholder="Search name or email…"
          className={cn(CONTROL, "h-9 w-full rounded-full pl-9 text-[13px]")}
        />
      </div>

      <DateRangePill
        name="Created"
        preset={get("added") === "custom" ? "" : get("added")}
        presets={choices(ADDED_PRESETS, ADDED_LABELS)}
        from={get("added") === "custom" ? get("from") : ""}
        to={get("added") === "custom" ? get("to") : ""}
        onPreset={(added) => apply({ added, from: "", to: "" })}
        onRange={(from, to) => apply({ added: "custom", from, to })}
      />

      {FILTERS.map((filter) => (
        <FilterPill
          key={filter.key}
          name={filter.name}
          value={get(filter.key)}
          options={filter.options}
          onChange={(value) => apply({ [filter.key]: value })}
        />
      ))}

      {anyFilter ? (
        <button
          type="button"
          onClick={clearAll}
          aria-label="Clear search and filters"
          className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X aria-hidden="true" className="size-3.5" />
          Clear
        </button>
      ) : null}
    </div>
  );
}
