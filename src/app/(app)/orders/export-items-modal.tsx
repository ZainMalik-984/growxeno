"use client";

import { useState, useTransition } from "react";
import { Download, Copy, Check, X } from "lucide-react";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { OrderItemStatus } from "@/generated/prisma/client";
import type { AlertFilter } from "@/lib/orders/alert-rules";
import { ITEM_EXTRA_FILTER_LABELS, type ItemExtraFilters } from "@/lib/orders/item-filters";
import { ColumnPicker, useDraftColumnSettings } from "./column-picker";
import { fetchExportItems, type ExportItemRow } from "./export-items-actions";
import { DEFAULT_ITEM_COLS, ITEM_COLS, ITEM_COLS_STORAGE_KEY, type ItemColKey } from "./item-columns";
import { AlertFilterOptions, AlertSwitch, Segmented } from "./order-filter-bar";

const ALL_STATUSES = ["PENDING", "PROCESSING", "REFILL", "DONE", "CANCELLED"] as const;
const ACTIVE_STATUSES: readonly OrderItemStatus[] = ["PENDING", "PROCESSING", "REFILL"];
const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  PROCESSING: "Processing",
  REFILL: "Refill",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
}

function num(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString();
}

/** The table's columns, and the order number a file needs to be read on its own. */
type ExportColKey = "orderNumber" | ItemColKey;
const EXPORT_COLS: readonly { key: ExportColKey; label: string }[] = [{ key: "orderNumber", label: "Order #" }, ...ITEM_COLS];
const DEFAULT_EXPORT_COLS: readonly ExportColKey[] = ["orderNumber", ...DEFAULT_ITEM_COLS];

/** A file is read later, so it carries dates where the screen counts days. */
function cellOf(row: ExportItemRow, key: ExportColKey): string {
  switch (key) {
    case "orderNumber":
      return String(row.orderNumber);
    case "service":
      return row.serviceName;
    case "channel":
      return row.channelLink ?? "";
    case "status":
      return row.status;
    case "assignee":
      return row.assigneeName ?? "";
    case "assignedDays":
      return formatDate(row.assignedAt);
    case "start":
      return num(row.startingCount);
    case "current":
      return num(row.currentCount);
    case "completed":
      return num(row.completed);
    case "need":
      return num(row.need);
    case "remaining":
      return num(row.remaining);
    case "stop":
      return num(row.targetCount);
    case "deadline":
      return formatDate(row.deadline);
  }
}

/** The Items view's filters, as the page has them. */
export type ExportScreen = {
  search?: string;
  itemStatus?: OrderItemStatus;
  outsourcedWorkerId?: string;
  pay?: "paid" | "unpaid";
  alert?: AlertFilter;
  /** The rest of the page's filters: the popup has no controls for them, only a way to drop them. */
  more?: ItemExtraFilters;
};

type Filters = { search: string; statuses: ReadonlySet<OrderItemStatus>; workerId: string; pay: "" | "paid" | "unpaid"; alert: AlertFilter | null; more: ItemExtraFilters | null };

/** What the popup opens with: the Items view as it is on screen; from the Orders view, the active items. */
function startingFilters(screen: ExportScreen | null): Filters {
  if (!screen) return { search: "", statuses: new Set(ACTIVE_STATUSES), workerId: "", pay: "", alert: null, more: null };
  return {
    search: screen.search ?? "",
    statuses: new Set(screen.itemStatus ? [screen.itemStatus] : ALL_STATUSES),
    workerId: screen.outsourcedWorkerId ?? "",
    pay: screen.pay ?? "",
    alert: screen.alert ?? null,
    more: screen.more && Object.keys(screen.more).length > 0 ? screen.more : null,
  };
}

const FIELD =
  "h-9 w-full rounded-[8px] border border-zinc-200 bg-white px-3 text-[13px] text-zinc-900 shadow-[0_1px_1px_rgba(16,24,40,0.03)] focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10";

export function ExportItemsModal({
  outsourcedWorkers,
  showPay,
  showAlerts = false,
  screen,
}: {
  outsourcedWorkers: { id: string; name: string }[];
  /** Worker pay, paid or unpaid: only for those who may see costs. */
  showPay: boolean;
  /** The open-alert filter: the team's. */
  showAlerts?: boolean;
  /** Null on the Orders view, which has no item filters. */
  screen: ExportScreen | null;
}) {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState(() => startingFilters(screen));
  const columns = useDraftColumnSettings(EXPORT_COLS, DEFAULT_EXPORT_COLS);
  const [result, setResult] = useState<{ key: string; rows: ExportItemRow[]; total: number } | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Rows fetched for other filters are not shown, copied or saved.
  const filterKey = JSON.stringify([filters.search.trim(), ALL_STATUSES.filter((s) => filters.statuses.has(s)), filters.workerId, filters.pay, filters.alert, filters.more]);
  const rows = result?.key === filterKey ? result.rows : null;
  const shown = columns.shown;
  const headers = shown.map((key) => EXPORT_COLS.find((c) => c.key === key)!.label);

  // Start from the screen each time; changes here stay here.
  function handleOpen() {
    setFilters(startingFilters(screen));
    columns.load(ITEM_COLS_STORAGE_KEY);
    setResult(null);
    setError(null);
    setOpen(true);
  }

  function toggleStatus(status: OrderItemStatus) {
    const next = new Set(filters.statuses);
    if (next.has(status)) next.delete(status);
    else next.add(status);
    setFilters({ ...filters, statuses: next });
  }

  function handleFetch() {
    setError(null);
    startTransition(async () => {
      const response = await fetchExportItems({
        search: filters.search.trim() || undefined,
        outsourcedWorkerId: filters.workerId || undefined,
        itemStatus: filters.statuses.size > 0 ? [...filters.statuses] : undefined,
        workerPay: filters.pay || undefined,
        alert: filters.alert ?? undefined,
        more: filters.more ?? undefined,
      });
      if (response.ok) {
        setResult({ key: filterKey, rows: response.rows, total: response.total });
        setSelected(new Set(response.rows.map((_, i) => i)));
      } else {
        setError(response.error);
        setResult(null);
      }
    });
  }

  function selectedValues() {
    return (rows ?? []).filter((_, i) => selected.has(i)).map((row) => shown.map((key) => cellOf(row, key)));
  }

  function handleCopy() {
    if (!rows) return;
    const lines = [headers, ...selectedValues()].map((values) => values.join("\t"));
    navigator.clipboard.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleExportExcel() {
    if (!rows) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([headers, ...selectedValues()]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Items");
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `order-items-${date}.xlsx`);
  }

  function handleClose() {
    setOpen(false);
  }

  return (
    <>
      <button
        onClick={handleOpen}
        className={buttonVariants({ variant: "ghost", className: "inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium" })}
      >
        <Download aria-hidden="true" className="size-3.5" />
        Export items
      </button>

      <Modal open={open} onClose={handleClose} labelledBy="export-items-title" className={SHEET_CLASS}>
        {/* Stays in view while the popup scrolls. */}
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-100 bg-white px-5 py-3">
          <h2 id="export-items-title" className="text-base font-semibold text-zinc-900">
            Export order items
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-[8px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="p-5">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleFetch();
            }}
          >
            <div>
              <label htmlFor="export-search" className="mb-1.5 block text-[13px] font-medium text-zinc-700">
                Search
              </label>
              <input
                id="export-search"
                type="search"
                value={filters.search}
                maxLength={120}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                placeholder="Order #, link, service or worker"
                className={FIELD}
              />
            </div>

            {outsourcedWorkers.length > 0 && (
              <div>
                <label htmlFor="export-worker" className="mb-1.5 block text-[13px] font-medium text-zinc-700">
                  Outsourced worker
                </label>
                <select id="export-worker" value={filters.workerId} onChange={(e) => setFilters({ ...filters, workerId: e.target.value })} className={FIELD}>
                  <option value="">All workers</option>
                  {outsourcedWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showAlerts && (
              <div className="space-y-3">
                <AlertSwitch checked={filters.alert !== null} onChange={(on) => setFilters({ ...filters, alert: on ? {} : null })} />
                {filters.alert ? <AlertFilterOptions value={filters.alert} onChange={(alert) => setFilters({ ...filters, alert })} /> : null}
              </div>
            )}

            {filters.more && (
              <p className="flex flex-wrap items-baseline gap-x-2 rounded-[8px] bg-indigo-50/60 px-3 py-2 text-[13px] text-zinc-700">
                <span>
                  Also using the page&apos;s filters: {(Object.keys(filters.more) as (keyof ItemExtraFilters)[]).map((key) => ITEM_EXTRA_FILTER_LABELS[key]).join(", ")}
                </span>
                <button type="button" onClick={() => setFilters({ ...filters, more: null })} className="font-medium text-indigo-600 hover:underline">
                  Remove
                </button>
              </p>
            )}

            {/* Status multiselect */}
            <div>
              <p className="mb-2 text-[13px] font-medium text-zinc-700">Status</p>
              <div className="flex flex-wrap gap-2">
                {ALL_STATUSES.map((status) => {
                  const checked = filters.statuses.has(status);
                  return (
                    <label
                      key={status}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors select-none",
                        checked
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                          : "border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-700",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => toggleStatus(status)}
                      />
                      {STATUS_LABELS[status]}
                    </label>
                  );
                })}
              </div>
            </div>

            {showPay && (
              <Segmented
                label="Worker pay"
                value={filters.pay}
                onChange={(pay) => setFilters({ ...filters, pay: pay as Filters["pay"] })}
                options={[["unpaid", "Unpaid"], ["paid", "Paid"]]}
              />
            )}

            <ColumnPicker
              columns={EXPORT_COLS}
              settings={columns}
              label={`Choose columns (${shown.length} of ${EXPORT_COLS.length})`}
              buttonClassName="h-9 border border-zinc-200 bg-white px-3 text-[13px] font-medium"
            />

            {/* Fetch button */}
            <button
              type="submit"
              disabled={isPending}
              className={buttonVariants({ variant: "accent", className: "h-9 w-full rounded-[8px] text-[13px] font-semibold" })}
            >
              {isPending ? "Fetching…" : "Fetch items"}
            </button>

            {error && <p className="text-[13px] text-red-600">{error}</p>}
          </form>

          {/* Results */}
          {rows !== null && (
            <div className="mt-5">
              {result!.total > rows.length && (
                <p className="mb-2 text-[13px] text-amber-800">
                  Only the first {rows.length.toLocaleString()} of {result!.total.toLocaleString()} items. Narrow the filters to get the rest.
                </p>
              )}
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] text-zinc-500">
                  {rows.length === 0
                    ? "No items found"
                    : selected.size === rows.length
                      ? `${rows.length} item${rows.length === 1 ? "" : "s"}`
                      : `${selected.size} of ${rows.length} selected`}
                </p>
                {rows.length > 0 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      disabled={shown.length === 0}
                      className={buttonVariants({ variant: "ghost", className: "h-8 gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium" })}
                    >
                      {copied ? <Check className="size-3.5 text-green-600" /> : <Copy className="size-3.5" />}
                      {copied ? "Copied!" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={shown.length === 0}
                      className={buttonVariants({ variant: "ghost", className: "h-8 gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium" })}
                    >
                      <Download className="size-3.5" />
                      Export Excel
                    </button>
                  </div>
                )}
              </div>

              {rows.length > 0 && (
                <div className="overflow-auto rounded-[8px] border border-zinc-200" style={{ maxHeight: "340px" }}>
                  <table className="w-full text-[12px]">
                    <thead className="sticky top-0 bg-zinc-50">
                      <tr>
                        <th className="border-b border-zinc-200 pl-3 pr-2 py-2">
                          <input
                            type="checkbox"
                            className="size-3.5 rounded accent-indigo-600"
                            checked={selected.size === rows.length}
                            onChange={() =>
                              setSelected(selected.size === rows.length ? new Set() : new Set(rows.map((_, i) => i)))
                            }
                          />
                        </th>
                        {headers.map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap border-b border-zinc-200 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500 last:pr-4"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white">
                      {rows.map((row, i) => (
                        <tr
                          key={i}
                          className={cn("hover:bg-zinc-50/60", !selected.has(i) && "opacity-40")}
                          onClick={() =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(i)) next.delete(i);
                              else next.add(i);
                              return next;
                            })
                          }
                        >
                          <td className="pl-3 pr-2 py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              className="size-3.5 rounded accent-indigo-600"
                              checked={selected.has(i)}
                              onChange={() =>
                                setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(i)) next.delete(i);
                                  else next.add(i);
                                  return next;
                                })
                              }
                            />
                          </td>
                          {shown.map((key) => {
                            const val = cellOf(row, key);
                            return (
                              <td key={key} className="whitespace-nowrap px-3 py-2 text-zinc-700 last:pr-4">
                                {key === "channel" && row.channelLink ? (
                                  <a href={row.channelLink} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline" onClick={(e) => e.stopPropagation()}>
                                    {val}
                                  </a>
                                ) : (
                                  val || <span className="text-zinc-400">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
