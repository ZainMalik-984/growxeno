import { StatusBadge } from "@/components/ui/status-dot";
import { Card, PHONE_FLUSH } from "@/components/ui/card";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import { ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import { safeExternalHref } from "@/lib/orders/url-normalize";
import { cn } from "@/lib/utils";
import type { FlatOrderItemRow } from "@/lib/orders/queries";

function fmt(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function num(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString();
}

export function OrderItemsTable({ rows }: { rows: FlatOrderItemRow[] }) {
  if (rows.length === 0) {
    return (
      <Card className="border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)]">
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <p className="text-sm font-medium text-zinc-900">No items found</p>
          <p className="mt-1 text-[13px] text-zinc-500">Try changing the filters.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className={cn("border-zinc-200/80 overflow-hidden p-0 sm:p-0 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)]", PHONE_FLUSH)}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-zinc-100">
              {["#", "Service", "Channel", "Status", "Assignee", "Start", "Need", "Stop", "Assigned", "Deadline"].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500 first:pl-5 last:pr-5"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((row) => {
              const href = row.channelLink ? safeExternalHref(row.channelLink) : null;
              const need =
                row.targetCount != null && row.startingCount != null
                  ? row.targetCount - row.startingCount
                  : null;
              return (
                <tr key={row.id} className="hover:bg-zinc-50/60">
                  <td className="whitespace-nowrap pl-5 pr-4 py-3 font-medium text-zinc-900">#{row.orderNumber}</td>
                  <td className="px-4 py-3 text-zinc-700 max-w-[160px] truncate">{row.serviceName}</td>
                  <td className="px-4 py-3">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-indigo-600 hover:underline truncate block max-w-[180px]"
                      >
                        {row.channelLink}
                      </a>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      tone={ITEM_STATUS_TONE[row.status]}
                      label={ORDER_ITEM_STATUS_LABELS[row.status]}
                      className="px-2 py-0.5"
                    />
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{row.outsourcedWorker?.name ?? <span className="text-zinc-400">—</span>}</td>
                  <td className="px-4 py-3 tabular-nums text-zinc-700">{num(row.startingCount)}</td>
                  <td className="px-4 py-3 tabular-nums text-zinc-700">{num(need)}</td>
                  <td className="px-4 py-3 tabular-nums text-zinc-700">{num(row.targetCount)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-700">{fmt(row.assignedAt)}</td>
                  <td className="whitespace-nowrap pr-5 pl-4 py-3 text-zinc-700">{fmt(row.deadline)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
