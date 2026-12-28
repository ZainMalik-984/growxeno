"use client";

import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, Columns3, GripVertical } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

/**
 * The "choose and reorder columns" list shared by the orders and order items
 * tables, which keep the choice in this browser (localStorage), and by the
 * items export, which only borrows it.
 */

export type ColumnDef<K extends string> = { key: K; label: string };

const CHANGED = "column-settings";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(storageKey: string): string | null {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

/** Saved order and visibility, with unknown columns dropped and new ones given their default place and visibility. */
function parseColumnSettings<K extends string>(raw: string | null, columns: readonly ColumnDef<K>[], defaultVisible: readonly K[]) {
  const keys = columns.map((column) => column.key);
  let order = keys;
  let visible = new Set<K>(defaultVisible);
  try {
    const saved = raw ? (JSON.parse(raw) as { order?: unknown; visible?: unknown }) : null;
    let added: K[] = [];
    if (Array.isArray(saved?.order)) {
      const known = saved.order.filter((key): key is K => keys.includes(key as K));
      added = keys.filter((key) => !known.includes(key));
      // Each goes after the column that precedes it by default.
      order = added.reduce((list, key) => {
        const at = list.indexOf(keys[keys.indexOf(key) - 1]!) + 1;
        return [...list.slice(0, at), key, ...list.slice(at)];
      }, known);
    }
    if (Array.isArray(saved?.visible)) {
      visible = new Set([...saved.visible.filter((key): key is K => keys.includes(key as K)), ...added.filter((key) => defaultVisible.includes(key))]);
    }
  } catch {
    // A damaged value falls back to the defaults.
  }
  return { order, visible };
}

/** What the picker works with; `write` decides where a change goes. */
function columnSettings<K extends string>(order: K[], visible: ReadonlySet<K>, write: (order: K[], visible: Set<K>) => void) {
  return {
    order,
    visible,
    /** Visible columns, in the chosen order. */
    shown: order.filter((key) => visible.has(key)),
    toggle: (key: K) => {
      const next = new Set(visible);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      write([...order], next);
    },
    move: (from: K, to: K) => write(arrayMove([...order], order.indexOf(from), order.indexOf(to)), new Set(visible)),
  };
}

/** The choice for a table, saved in this browser under `storageKey`. */
export function useColumnSettings<K extends string>(storageKey: string, columns: readonly ColumnDef<K>[], defaultVisible: readonly K[]) {
  // The server (and the first client render) use the defaults, so the markup matches.
  const raw = useSyncExternalStore(subscribe, () => read(storageKey), () => null);
  const { order, visible } = parseColumnSettings(raw, columns, defaultVisible);

  return columnSettings(order, visible, (nextOrder, nextVisible) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ order: nextOrder, visible: [...nextVisible] }));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(CHANGED));
  });
}

/** A copy of a saved choice to change freely; nothing is written back (the export popup). */
export function useDraftColumnSettings<K extends string>(columns: readonly ColumnDef<K>[], defaultVisible: readonly K[]) {
  const [draft, setDraft] = useState(() => parseColumnSettings(null, columns, defaultVisible));

  return {
    ...columnSettings(draft.order, draft.visible, (order, visible) => setDraft({ order, visible })),
    /** Start again from the choice saved under this key. */
    load: (storageKey: string) => setDraft(parseColumnSettings(read(storageKey), columns, defaultVisible)),
  };
}

export type ColumnSettings<K extends string> = ReturnType<typeof columnSettings<K>>;

const PANEL_WIDTH = 192;

const noSubscribe = () => () => {};
const popoverSupported = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

/**
 * The icon button at the end of a table's header row, and the column list it
 * opens. The list uses the browser's popover layer, so a short table's card
 * never clips it.
 */
export function ColumnPicker<K extends string>({
  columns,
  settings,
  label,
  buttonClassName,
}: {
  columns: readonly ColumnDef<K>[];
  settings: ColumnSettings<K>;
  /** Text beside the icon, where the icon alone would be missed. */
  label?: string;
  buttonClassName?: string;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const supported = useSyncExternalStore(noSubscribe, popoverSupported, () => false);
  const sensors = useSensors(useSensor(PointerSensor));

  // Under the button, right-aligned; above it when the list only fits better there.
  const place = () => {
    const button = buttonRef.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    const rect = button.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 14;
    const above = rect.top - 14;
    const up = below < columns.length * 32 + 14 && above > below;
    panel.style.top = up ? "auto" : `${rect.bottom + 6}px`;
    panel.style.bottom = up ? `${window.innerHeight - rect.top + 6}px` : "auto";
    panel.style.maxHeight = `${up ? above : below}px`;
    panel.style.left = `${Math.max(8, rect.right - PANEL_WIDTH)}px`;
  };

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !supported) return;
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === "open") place();
    };
    const onToggle = (event: Event) => setOpen((event as ToggleEvent).newState === "open");
    panel.addEventListener("beforetoggle", onBeforeToggle);
    panel.addEventListener("toggle", onToggle);
    return () => {
      panel.removeEventListener("beforetoggle", onBeforeToggle);
      panel.removeEventListener("toggle", onToggle);
    };
  });

  // Stay with the button when the page moves under it.
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  });

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) settings.move(active.id as K, over.id as K);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label ? undefined : "Columns"}
        title="Columns"
        aria-controls={id}
        aria-expanded={open}
        popoverTarget={supported ? id : undefined}
        onClick={supported ? undefined : () => setOpen((value) => !value)}
        className={cn(
          "rounded-[6px] text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
          label ? "inline-flex items-center gap-1.5" : "grid size-6 place-items-center",
          buttonClassName,
        )}
      >
        <Columns3 aria-hidden="true" className="size-4" />
        {label}
      </button>
      <div
        ref={panelRef}
        id={id}
        popover={supported ? "auto" : undefined}
        role="group"
        aria-label="Columns"
        hidden={!supported && !open}
        style={{ width: PANEL_WIDTH }}
        className={cn(
          "z-50 m-0 rounded-[10px] border border-zinc-200 bg-white py-1.5 text-left font-normal normal-case tracking-normal shadow-[0_8px_24px_-4px_rgba(16,24,40,0.12)]",
          supported ? "fixed inset-auto" : "absolute right-0",
        )}
      >
        <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={settings.order} strategy={verticalListSortingStrategy}>
            {settings.order.map((key) => (
              <ColumnItem
                key={key}
                column={columns.find((column) => column.key === key)!}
                on={settings.visible.has(key)}
                onToggle={() => settings.toggle(key)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </>
  );
}

function ColumnItem({ column, on, onToggle }: { column: ColumnDef<string>; on: boolean; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: column.key });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex items-center gap-2 px-2 py-1.5 hover:bg-zinc-50"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none text-zinc-300 hover:text-zinc-500 active:cursor-grabbing"
        aria-label={`Drag to reorder ${column.label}`}
      >
        <GripVertical aria-hidden="true" className="size-3.5 shrink-0" />
      </button>
      <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className="flex flex-1 items-center gap-2 text-left text-[13px] text-zinc-700">
        <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border transition", on ? "border-indigo-600 bg-indigo-600" : "border-zinc-300")}>
          {on ? <Check className="size-2.5 text-white" strokeWidth={3} /> : null}
        </span>
        {column.label}
      </button>
    </div>
  );
}
