import Link from "next/link";

import { formatPay } from "@/lib/finance/format-pay";
import type { WorkerPaymentRow } from "@/lib/finance/queries";

/** What a payment to an outsourced worker covered: its tasks, and what is still credit. */
export function PaymentCoverage({ payment }: { payment: WorkerPaymentRow }) {
  // Payments to internal staff are not matched to tasks.
  if (!payment.outsourcedWorkerId) return null;
  const credit = payment.unused > 0 ? `${formatPay(payment.unused, payment.currency)} credit` : null;

  if (payment.tasks.length === 0) {
    return <p className="mt-1 text-xs font-medium text-emerald-700">{credit ? `${credit}, no task yet` : "No tasks"}</p>;
  }

  const count = `${payment.tasks.length} task${payment.tasks.length === 1 ? "" : "s"}`;
  return (
    <details className="group mt-1 text-xs">
      <summary className="inline-flex cursor-pointer list-none flex-wrap items-center gap-x-1.5 rounded-[6px] font-medium text-indigo-600 hover:underline [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
          ›
        </span>
        Covers {count}
        {credit ? <span className="font-medium text-emerald-700">· {credit}</span> : null}
      </summary>
      <ul className="mt-2 divide-y divide-zinc-100 overflow-hidden rounded-[10px] border border-zinc-200/80 bg-zinc-50/70">
        {payment.tasks.map((task) => (
          <li key={task.itemId} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
            <Link href={`/orders/${task.orderId}#item-${task.itemId}`} className="min-w-0 truncate text-zinc-700 hover:text-indigo-600 hover:underline">
              #{task.orderNumber} · {task.serviceName}
            </Link>
            <span className="shrink-0 font-medium tabular-nums text-zinc-900">{formatPay(task.amount, payment.currency)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
