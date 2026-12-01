"use client";

import { useState, useTransition } from "react";
import { Download, ChevronDown, ChevronUp, Copy, Check } from "lucide-react";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchExportItems, type ExportItemRow } from "./export-items-actions";

const ALL_STATUSES = ["PENDING", "PROCESSING", "REFILL", "DONE", "CANCELLED"] as const;
const ACTIVE_STATUSES = new Set(["PENDING", "PROCESSING", "REFILL"]);
const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  PROCESSING: "Processing",
  REFILL: "Refill",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function num(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString();
}

const HEADERS = ["Order #", "Service", "Channel", "Status", "Assignee", "Start", "Need", "Stop", "Assigned At", "Deadline"];

function rowToValues(row: ExportItemRow): string[] {
  return [
    String(row.orderNumber),
    row.serviceName,
    row.channelLink ?? "",
    row.status,
    row.outsourcedWorkerName ?? "",
    num(row.startingCount),
    num(row.need),
    num(row.targetCount),
    formatDate(row.assignedAt),
    formatDate(row.deadline),
  ];
}

export function ExportItemsModal({ outsourcedWorkers }: { outsourcedWorkers: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [workerFilter, setWorkerFilter] = useState("");
  const [statusFilters, setStatusFilters] = useState<Set<string>>(new Set(ACTIVE_STATUSES));
  const [rows, setRows] = useState<ExportItemRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggleStatus(status: string) {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  function handleFetch() {
    setError(null);
    startTransition(async () => {
      const result = await fetchExportItems({
        outsourcedWorkerId: workerFilter || undefined,
        itemStatus: statusFilters.size > 0 ? [...statusFilters] : undefined,
      });
      if (result.ok) {
        setRows(result.rows);
      } else {
        setError(result.error);
        setRows(null);
      }
    });
  }

  function handleCopy() {
    if (!rows) return;
    const lines = [HEADERS.join("\t"), ...rows.map((r) => rowToValues(r).join("\t"))];
    navigator.clipboard.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleExportExcel() {
    if (!rows) return;
    const XLSX = await import("xlsx");
    const data = [HEADERS, ...rows.map(rowToValues)];
    const ws = XLSX.utils.aoa_to_sheet(data);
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
        onClick={() => setOpen(true)}
        className={buttonVariants({ variant: "ghost", className: "hidden h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium md:inline-flex" })}
      >
        <Download aria-hidden="true" className="size-3.5" />
        Export items
      </button>

      <Modal open={open} onClose={handleClose} labelledBy="export-items-title" className={SHEET_CLASS}>
        <div className="p-5">
          <h2 id="export-items-title" className="text-base font-semibold text-zinc-900">
            Export order items
          </h2>

          <div className="mt-4 space-y-4">
            {/* Outsourced worker filter */}
            <div>
              <label htmlFor="export-worker" className="mb-1.5 block text-[13px] font-medium text-zinc-700">
                Outsourced worker
              </label>
              <select
                id="export-worker"
                value={workerFilter}
                onChange={(e) => setWorkerFilter(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-zinc-200 bg-white px-3 text-[13px] text-zinc-900 shadow-[0_1px_1px_rgba(16,24,40,0.03)] focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              >
                <option value="">All workers</option>
                {outsourcedWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status multiselect */}
            <div>
              <p className="mb-2 text-[13px] font-medium text-zinc-700">Status</p>
              <div className="flex flex-wrap gap-2">
                {ALL_STATUSES.map((status) => {
                  const checked = statusFilters.has(status);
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

            {/* More filters toggle */}
            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              className="flex items-center gap-1 text-[12px] font-medium text-zinc-500 hover:text-zinc-700"
            >
              {showMoreFilters ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              {showMoreFilters ? "Fewer filters" : "More filters"}
            </button>

            {/* Fetch button */}
            <button
              type="button"
              onClick={handleFetch}
              disabled={isPending}
              className={buttonVariants({ variant: "accent", className: "h-9 w-full rounded-[8px] text-[13px] font-semibold" })}
            >
              {isPending ? "Fetching…" : "Fetch items"}
            </button>

            {error && <p className="text-[13px] text-red-600">{error}</p>}
          </div>

          {/* Results */}
          {rows !== null && (
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] text-zinc-500">
                  {rows.length === 0 ? "No items found" : `${rows.length} item${rows.length === 1 ? "" : "s"}`}
                </p>
                {rows.length > 0 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={buttonVariants({ variant: "ghost", className: "h-8 gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium" })}
                    >
                      {copied ? <Check className="size-3.5 text-green-600" /> : <Copy className="size-3.5" />}
                      {copied ? "Copied!" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportExcel}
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
                        {HEADERS.map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap border-b border-zinc-200 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500 first:pl-4 last:pr-4"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white">
                      {rows.map((row, i) => (
                        <tr key={i} className="hover:bg-zinc-50/60">
                          {rowToValues(row).map((val, j) => (
                            <td key={j} className="whitespace-nowrap px-3 py-2 text-zinc-700 first:pl-4 last:pr-4">
                              {j === 2 && row.channelLink ? (
                                <a href={row.channelLink} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
                                  {val}
                                </a>
                              ) : (
                                val || <span className="text-zinc-400">—</span>
                              )}
                            </td>
                          ))}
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
