"use client";

import { type KeyboardEvent, type ReactNode, useState } from "react";

import { cn } from "@/lib/utils";

/** How many rows a tab shows before "Show all". */
const PREVIEW = 8;

export type PaymentTab = {
  key: string;
  label: string;
  /** Everything there is, which can be more than the rows sent. */
  count: number;
  note?: ReactNode;
  /** What can be done from this tab, shown beside the tabs while it is open. */
  action?: ReactNode;
  /** One `<li>` each, rendered on the server. */
  rows: ReactNode[];
  empty: string;
  /** Where to see the ones beyond the rows sent. */
  more?: ReactNode;
};

/** A worker's money, one list per tab. */
export function PaymentTabs({ tabs }: { tabs: PaymentTab[] }) {
  const [selected, setSelected] = useState(tabs[0]?.key);
  const [expanded, setExpanded] = useState<string | null>(null);

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length]!;
    setSelected(next.key);
    document.getElementById(`payment-tab-${next.key}`)?.focus();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3 sm:px-6">
        <div role="tablist" aria-label="Payments" className="inline-flex max-w-full gap-1 rounded-[9px] bg-zinc-100 p-1">
          {tabs.map((tab, index) => {
            const active = tab.key === selected;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`payment-tab-${tab.key}`}
                aria-selected={active}
                aria-controls={`payment-panel-${tab.key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setSelected(tab.key)}
                onKeyDown={(event) => move(event, index)}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40",
                  active ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-zinc-500 hover:text-zinc-800",
                )}
              >
                {tab.label}
                <span className="rounded-full bg-zinc-200/70 px-1.5 text-[11px] tabular-nums text-zinc-600">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
        {tabs.map((tab) =>
          tab.key === selected && tab.action ? (
            <div key={tab.key} className="flex flex-wrap items-center gap-2">
              {tab.action}
            </div>
          ) : null,
        )}
      </div>

      {tabs.map((tab) => {
        const all = expanded === tab.key;
        return (
          <div key={tab.key} role="tabpanel" id={`payment-panel-${tab.key}`} aria-labelledby={`payment-tab-${tab.key}`} hidden={tab.key !== selected}>
            {tab.note && tab.rows.length > 0 ? <p className="bg-zinc-50/70 px-5 py-2.5 text-xs text-zinc-600 sm:px-6">{tab.note}</p> : null}
            {tab.rows.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-zinc-500">{tab.empty}</p>
            ) : (
              <ul className="divide-y divide-zinc-100">{all ? tab.rows : tab.rows.slice(0, PREVIEW)}</ul>
            )}
            {tab.rows.length > PREVIEW || (all && tab.more) ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 px-5 py-2.5 text-[13px] sm:px-6">
                <button
                  type="button"
                  aria-expanded={all}
                  onClick={() => setExpanded(all ? null : tab.key)}
                  className="rounded-[6px] font-medium text-indigo-600 hover:underline"
                >
                  {all ? "Show fewer" : `Show all ${tab.rows.length}`}
                </button>
                {all ? tab.more : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
