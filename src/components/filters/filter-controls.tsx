"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { ActionMenu } from "@/components/ui/action-menu";
import { cn } from "@/lib/utils";

/** The pieces the list filter bars (Orders, Customers) share. */

/** Field chrome matching the New Order page. */
export const CONTROL =
  "h-10 rounded-[8px] border border-zinc-200 bg-white px-3 text-sm text-ink shadow-[0_1px_1px_rgba(16,24,40,0.03)] " +
  "hover:border-zinc-300 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10";

/** A bare icon inside the search input. */
export const ICON_BUTTON = "relative grid size-7 place-items-center rounded-[6px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

/** How many filters are on, pinned to the corner of the filter icon. */
export function CountBadge({ count }: { count: number }) {
  return (
    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-indigo-600 px-1 text-[9px] font-semibold leading-none text-white">
      {count}
    </span>
  );
}

/** A filter pill's look; `on` when it is narrowing the list. */
export const pillClass = (on: boolean) =>
  cn(
    "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
    on
      ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800"
      : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50",
  );

/** A filter as one small pill: its name, or what it is set to, over a list of choices. */
export function FilterPill({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: string;
  options: readonly (readonly [string, string])[];
  /** "" is "Any". */
  onChange: (value: string) => void;
}) {
  const chosen = options.find(([key]) => key === value)?.[1];
  const text = chosen ? `${name}: ${chosen}` : name;
  return (
    <ActionMenu
      label={text}
      align="start"
      buttonClassName={cn("size-auto", pillClass(Boolean(chosen)))}
      trigger={
        <>
          {text}
          <ChevronDown aria-hidden="true" className="size-3.5 opacity-60" />
        </>
      }
      items={[
        { label: "Any", checked: !chosen, onSelect: () => onChange("") },
        "separator",
        ...options.map(([key, label]) => ({ label, checked: value === key, onSelect: () => onChange(key) })),
      ]}
    />
  );
}

export function Picker({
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
