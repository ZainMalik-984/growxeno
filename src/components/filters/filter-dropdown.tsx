"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * A filter's dropdown (owner request, 2027-01-02): each choice has a picture,
 * and with `grid` the choices are tiles rather than a list. On a phone it opens
 * in the flow of the filter sheet; from md up it floats under its button.
 */

export type DropdownOption = { id: string; label: string; icon: ReactNode };

/** Search is offered once there are more choices than this. */
const SEARCH_ABOVE = 8;

export function FilterDropdown({
  label,
  anyLabel,
  anyIcon,
  options,
  value,
  onChange,
  grid = false,
  heading,
  disabled = false,
}: {
  label: string;
  /** The "nothing picked" choice, e.g. "Any service". */
  anyLabel: string;
  anyIcon: ReactNode;
  options: readonly DropdownOption[];
  value: string;
  /** "" is "any". */
  onChange: (value: string) => void;
  grid?: boolean;
  /** Shown above the choices. */
  heading?: ReactNode;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const chosen = options.find((option) => option.id === value);
  const needle = query.trim().toLowerCase();
  const matching = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const choices: readonly DropdownOption[] = needle ? matching : [{ id: "", label: anyLabel, icon: anyIcon }, ...matching];

  const close = (refocus: boolean) => {
    setOpen(false);
    setQuery("");
    if (refocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // The search box when there is one, else the choice already made.
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("input") ?? panel?.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus({ preventScroll: true });
    // Near the right edge of the screen it moves left to stay on it (a phone's is in the flow, so this does nothing there).
    const over = panel && rootRef.current ? rootRef.current.getBoundingClientRect().left + panel.offsetWidth - (document.documentElement.clientWidth - 16) : 0;
    if (panel && over > 0) panel.style.left = `${-over}px`;
    panel?.scrollIntoView?.({ block: "nearest" });
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      // Only the dropdown closes, not the sheet it sits in.
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const step = event.key === "ArrowDown" || (grid && event.key === "ArrowRight") ? 1 : event.key === "ArrowUp" || (grid && event.key === "ArrowLeft") ? -1 : 0;
    // Left and right move the cursor in the search box.
    if (step === 0 || (event.target instanceof HTMLInputElement && (event.key === "ArrowLeft" || event.key === "ArrowRight"))) return;
    event.preventDefault();
    const buttons = [...(panelRef.current?.querySelectorAll<HTMLElement>("[data-choice]") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    buttons[Math.min(buttons.length - 1, Math.max(0, at + step))]?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative min-w-0"
      // Tabbing on closes it. A click that focuses nothing is left to the mousedown handler.
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${chosen?.label ?? anyLabel}`}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={cn(
          "flex h-12 w-full items-center gap-2.5 rounded-[12px] border bg-white pl-1.5 pr-3 text-left transition",
          "shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-6px_rgba(16,24,40,0.14)]",
          "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20",
          "disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:opacity-60 disabled:shadow-none",
          chosen ? "border-indigo-400 ring-1 ring-indigo-400/40" : "border-zinc-200 enabled:hover:border-indigo-300",
        )}
      >
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center">
          {chosen?.icon ?? anyIcon}
        </span>
        <span aria-hidden="true" className="min-w-0 flex-1">
          <span className="block text-[10.5px] font-semibold uppercase leading-[14px] tracking-wider text-zinc-400">{label}</span>
          <span className={cn("block truncate text-[13px] font-semibold leading-4", chosen ? "text-indigo-700" : "text-zinc-800")}>{chosen?.label ?? anyLabel}</span>
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-zinc-400 transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={label}
          onKeyDown={onKeyDown}
          className={cn(
            "mt-2 rounded-[14px] border border-zinc-200 bg-white p-2 shadow-[0_24px_56px_-16px_rgba(16,24,40,0.35),0_4px_12px_-4px_rgba(16,24,40,0.12)]",
            "md:absolute md:left-0 md:top-full md:z-40 md:max-w-[calc(100vw-3rem)]",
            grid ? "md:w-[36rem]" : "md:w-full md:min-w-64",
          )}
        >
          {heading ? <div className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-[12px] font-semibold text-zinc-600">{heading}</div> : null}
          {options.length > SEARCH_ABOVE ? (
            <div className="relative mb-1.5 px-0.5">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                aria-label={`Search ${label.toLowerCase()}`}
                placeholder="Search…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-[10px] bg-zinc-100 pl-8 pr-2.5 text-[13px] outline-none ring-1 ring-inset ring-transparent placeholder:text-zinc-400 focus:bg-white focus:ring-indigo-400"
              />
            </div>
          ) : null}
          <div className={cn("max-h-[26rem] overflow-y-auto p-1", grid ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "space-y-0.5")}>
            {choices.map((choice) => {
              const on = choice.id === value;
              return (
                <button
                  key={choice.id}
                  type="button"
                  data-choice=""
                  aria-pressed={on}
                  onClick={() => {
                    onChange(choice.id);
                    close(true);
                  }}
                  className={cn(
                    "relative text-left text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                    grid
                      ? cn(
                          "flex min-h-[5.25rem] flex-col items-start justify-between gap-2 rounded-[12px] border p-2.5",
                          on ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20" : "border-zinc-200 bg-white hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-[0_8px_20px_-10px_rgba(79,70,229,0.45)]",
                        )
                      : cn("flex w-full items-center gap-2.5 rounded-[10px] py-1.5 pl-1.5 pr-9", on ? "bg-indigo-50 text-indigo-800" : "text-zinc-800 hover:bg-zinc-100"),
                  )}
                >
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center">
                    {choice.icon}
                  </span>
                  <span className={cn("min-w-0", grid ? "leading-tight" : "flex-1 truncate")}>{choice.label}</span>
                  {on ? (
                    <span aria-hidden="true" className={cn("absolute grid size-5 place-items-center rounded-full bg-indigo-600 text-white", grid ? "right-2 top-2" : "right-2 top-1/2 -translate-y-1/2")}>
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {matching.length === 0 && needle ? <p className="px-3 py-5 text-center text-[13px] text-zinc-500">Nothing matches “{query}”.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
