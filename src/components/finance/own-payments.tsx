import type { WorkerPaymentRow } from "@/lib/finance/queries";
import { PaymentListItem } from "./payment-list-item";

/** Payment dates are calendar dates, so no time zone shifts them. */
const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const SHOWN = 3;

/**
 * An outsourced worker's own payments, on their dashboard (2026-12-28, owner
 * request). The team's notes and who recorded each one are left out.
 */
export function OwnPayments({ payments }: { payments: readonly WorkerPaymentRow[] }) {
  if (payments.length === 0) {
    return <p className="px-4 pb-5 text-[13px] text-zinc-500 sm:px-5">Payments made to you show up here.</p>;
  }

  const item = (payment: WorkerPaymentRow) => {
    const date = dayFormat.format(payment.paymentDate);
    return (
      <PaymentListItem
        key={payment.id}
        payment={payment}
        title={date}
        details={[payment.reference]}
        receiptLabel={date}
        className="px-4 sm:px-5"
      />
    );
  };
  const older = payments.slice(SHOWN);

  return (
    <>
      <ul className="divide-y divide-zinc-100 border-t border-zinc-100">{payments.slice(0, SHOWN).map(item)}</ul>
      {older.length > 0 ? (
        <details className="border-t border-zinc-100">
          <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium text-indigo-600 hover:bg-zinc-50 sm:px-5">
            {older.length} older payment{older.length === 1 ? "" : "s"}
          </summary>
          <ul className="divide-y divide-zinc-100 border-t border-zinc-100">{older.map(item)}</ul>
        </details>
      ) : null}
    </>
  );
}
