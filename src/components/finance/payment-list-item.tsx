import type { ReactNode } from "react";

import { formatPay } from "@/lib/finance/format-pay";
import type { WorkerPaymentRow } from "@/lib/finance/queries";
import { cn } from "@/lib/utils";
import { PaymentCoverage } from "./payment-coverage";
import { ReceiptThumb } from "./receipt-thumbs";

/** One recorded payment in a list: its receipt, what it was for and what it covered. */
export function PaymentListItem({
  payment,
  title,
  details,
  receiptLabel,
  action,
  className,
}: {
  payment: WorkerPaymentRow;
  title: string;
  /** Joined into the line under the title; empty ones are left out. */
  details: (string | null)[];
  receiptLabel: string;
  action?: ReactNode;
  /** Side padding, to line up with the surrounding panel. */
  className?: string;
}) {
  return (
    <li className={cn("flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-zinc-50/60 sm:gap-4 sm:px-6", className)}>
      <ReceiptThumb paymentId={payment.id} receiptIds={payment.receiptIds} label={receiptLabel} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-0.5">
          <div className="min-w-0">
            <p className="break-words text-[13px] font-semibold text-zinc-900">{title}</p>
            <p className="break-words text-xs text-zinc-500">{details.filter(Boolean).join(" · ")}</p>
          </div>
          <p className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-zinc-900">{formatPay(payment.amount, payment.currency)}</p>
        </div>
        <PaymentCoverage payment={payment} />
      </div>
      {action}
    </li>
  );
}
