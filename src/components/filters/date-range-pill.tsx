"use client";

import { format, parseISO } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { DayPicker, type DateRange } from "react-day-picker";

import { pillClass } from "@/components/filters/filter-controls";
import { pktDateKey } from "@/lib/time/pkt";
import { cn } from "@/lib/utils";

const PANEL_WIDTH = 252;

/** Days small enough for seven of them to fit the panel. */
const DAY_SIZE = {
  "--rdp-day-width": "32px",
  "--rdp-day-height": "32px",
  "--rdp-day_button-width": "32px",
  "--rdp-day_button-height": "32px",
} as CSSProperties;

const noSubscribe = () => () => {};
const popoverSupported = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

/** "2026-12-24" ↔ the calendar's day, both read as plain calendar days. */
const toDay = (key: string) => (key ? parseISO(key) : undefined);
const toKey = (day: Date | undefined) => (day ? format(day, "yyyy-MM-dd") : "");

/** "1 Dec – 15 Dec", with the year only when it is not this one. */
function rangeText(from: string, to: string, today: string): string {
  const day = (key: string) => format(parseISO(key), key.slice(0, 4) === today.slice(0, 4) ? "d MMM" : "d MMM yyyy");
  if (from && to) return from === to ? day(from) : `${day(from)} – ${day(to)}`;
  if (from) return `From ${day(from)}`;
  return to ? `Up to ${day(to)}` : "";
}

/**
 * A date filter as one pill: quick choices, and a calendar for any range. The
 * calendar is a draft until Apply, so picking the first day does not filter.
 */
export function DateRangePill({
  name,
  preset,
  presets,
  from,
  to,
  onPreset,
  onRange,
}: {
  name: string;
  /** The quick choice that is on, or "". */
  preset: string;
  presets: readonly (readonly [string, string])[];
  /** "2026-12-01" days of a chosen range, or "". */
  from: string;
  to: string;
  /** "" is "any date". */
  onPreset: (preset: string) => void;
  onRange: (from: string, to: string) => void;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const supported = useSyncExternalStore(noSubscribe, popoverSupported, () => false);

  const today = pktDateKey();
  const chosen = presets.find(([key]) => key === preset)?.[1] ?? rangeText(from, to, today);
  const text = chosen ? `${name}: ${chosen}` : name;

  const hide = () => {
    const panel = panelRef.current;
    if (supported && panel?.matches(":popover-open")) panel.hidePopover();
    setOpen(false);
  };

  // Under the pill; above it when only that side has room.
  const place = () => {
    const button = buttonRef.current;
    const panel = panelRef.current;
    // Without popover support (tests, old browsers) CSS places it.
    if (!button || !panel || !supported) return;
    const rect = button.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < (panel.scrollHeight || 380) && above > below;
    panel.style.top = up ? "auto" : `${rect.bottom + 4}px`;
    panel.style.bottom = up ? `${window.innerHeight - rect.top + 4}px` : "auto";
    panel.style.maxHeight = `${up ? above : below}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - 8))}px`;
  };

  /** Each time it opens, the calendar starts from what is applied. */
  const onOpen = () => {
    setDraft(from || to ? { from: toDay(from || to), to: toDay(to || from) } : undefined);
    setOpen(true);
  };

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !supported) return;
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === "open") place();
    };
    const onToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === "open") {
        onOpen();
        place();
      } else setOpen(false);
    };
    panel.addEventListener("beforetoggle", onBeforeToggle);
    panel.addEventListener("toggle", onToggle);
    return () => {
      panel.removeEventListener("beforetoggle", onBeforeToggle);
      panel.removeEventListener("toggle", onToggle);
    };
  });

  // Placed again once the calendar is in, then kept with the pill as the page moves.
  useEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  });

  const choose = (key: string) => {
    hide();
    onPreset(key);
  };

  const applyRange = () => {
    if (!draft?.from) return;
    hide();
    onRange(toKey(draft.from), toKey(draft.to ?? draft.from));
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-controls={id}
        aria-expanded={open}
        popoverTarget={supported ? id : undefined}
        onClick={supported ? undefined : () => (open ? setOpen(false) : onOpen())}
        className={pillClass(Boolean(chosen))}
      >
        {text}
        <ChevronDown aria-hidden="true" className="size-3.5 opacity-60" />
      </button>
      <div
        ref={panelRef}
        id={id}
        popover={supported ? "auto" : undefined}
        role="dialog"
        aria-label={`${name} date range`}
        hidden={!supported && !open}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !supported) hide();
        }}
        style={{ width: PANEL_WIDTH }}
        className={cn(
          "z-50 m-0 overflow-y-auto rounded-[12px] border border-zinc-200 bg-white p-2 text-left shadow-[0_8px_24px_rgba(16,24,40,0.12),0_2px_6px_rgba(16,24,40,0.08)]",
          supported ? "fixed inset-auto" : "absolute",
        )}
      >
        <div className="grid grid-cols-2 gap-1">
          {presets.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => choose(key)}
              className={cn(
                "h-8 rounded-[7px] text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                preset === key ? "bg-indigo-50 text-indigo-700" : "bg-zinc-50 text-zinc-600 hover:bg-zinc-100",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Mounted only while open, so it opens on the month of what is applied. */}
        {open ? (
          <div className="mt-2 flex justify-center border-t border-zinc-100 pt-2">
            <DayPicker
              mode="range"
              resetOnSelect
              style={DAY_SIZE}
              selected={draft}
              onSelect={setDraft}
              defaultMonth={toDay(to || from || today)}
              disabled={{ after: parseISO(today) }}
            />
          </div>
        ) : null}

        <p className="mt-1 text-center text-[12px] text-zinc-500" aria-live="polite">
          {draft?.from ? rangeText(toKey(draft.from), toKey(draft.to ?? draft.from), today) : "Pick the first and last day"}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => choose("")}
            className="h-8 rounded-[7px] px-2.5 text-[12px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Any date
          </button>
          <button
            type="button"
            onClick={applyRange}
            disabled={!draft?.from}
            className="h-8 rounded-[7px] bg-indigo-600 px-3.5 text-[12px] font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 disabled:cursor-default disabled:opacity-40"
          >
            Apply
          </button>
        </div>
      </div>
    </>
  );
}
