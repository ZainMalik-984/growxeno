import Link from "next/link";
import type { ReactNode } from "react";

import { PaymentListItem } from "@/components/finance/payment-list-item";
import { PayWorkerButton, UseCreditButton } from "@/components/finance/pay-worker-button";
import { StatusDot, type StatusTone } from "@/components/ui/status-dot";
import { fromMinor, planPayment } from "@/lib/finance/allocation";
import { formatPay } from "@/lib/finance/format-pay";
import { getPayContext, type PayContext } from "@/lib/finance/pay-context";
import {
  getWorkerEarnings,
  listPaymentMismatches,
  listWorkerPayItems,
  listWorkerPayments,
  MAX_PAGE_SIZE,
  type WorkerPayItemRow,
} from "@/lib/finance/queries";
import type { WorkerPayStage } from "@/lib/finance/worker-pay-stage";
import { cn } from "@/lib/utils";
import { PaymentTabs } from "./payment-tabs";
import { PanelLink, WorkerPanel } from "./worker-panel";

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Karachi" });
// Payment dates are calendar dates (stored without a time), so they are read back in UTC.
const paymentDayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const PAY_STAGE: Record<WorkerPayStage, { tone: StatusTone; label: string }> = {
  earned: { tone: "done", label: "Earned" },
  awaiting: { tone: "review", label: "Awaiting confirmation" },
  inProgress: { tone: "progress", label: "In progress" },
};

/** Ready tasks the worker's credit already covers, per currency, oldest first. */
function creditOffers(context: PayContext | null) {
  if (!context) return [];
  return Object.entries(context.credit).flatMap(([currency, credit]) => {
    const tasks = context.tasks.filter((task) => task.currency === currency);
    const plan = planPayment({ credit, amount: 0, candidates: tasks, mode: "lump" });
    if (plan.paid.length === 0) return [];
    const spent = tasks.filter((task) => plan.paid.includes(task.itemId)).reduce((total, task) => total + task.price, 0);
    return [{ currency, paid: plan.paid, left: plan.left, spent: formatPay(fromMinor(spent), currency) }];
  });
}

/**
 * The Payments tab of a worker's page: what to pay them now, then their unpaid
 * and paid tasks and the payments made. Money is read here and nowhere else on
 * the page, so only when the tab is open (owner request, 2026-12-28). The page
 * checks the permission to see payments before rendering this; paying and
 * editing also need the permission to manage them.
 */
export async function PaymentsTab({ workerId, workerName, canManage }: { workerId: string; workerName: string; canManage: boolean }) {
  const [earnings, payItems, payments, mismatches, context] = await Promise.all([
    getWorkerEarnings({ outsourcedWorkerId: workerId }),
    listWorkerPayItems(workerId),
    listWorkerPayments({ outsourcedWorkerId: workerId, pageSize: MAX_PAGE_SIZE }),
    listPaymentMismatches(workerId),
    canManage ? getPayContext(workerId) : null,
  ]);
  const worker = { id: workerId, name: workerName };
  const toPay = Object.fromEntries(Object.entries(earnings.outstandingByCurrency).filter(([, amount]) => amount > 0));
  const owes = Object.keys(toPay).length > 0;
  const hasCredit = Object.values(earnings.creditByCurrency).some((amount) => amount > 0);
  const offers = creditOffers(context);
  const outside = Object.entries(earnings.paidOutsideByCurrency);

  return (
    <div className="space-y-4 md:space-y-6">
      {mismatches.length > 0 ? (
        <div role="alert" className="border-y border-amber-300 bg-amber-50 px-5 py-3 text-[13px] text-amber-900 md:rounded-[12px] md:border-x">
          Payment money doesn’t match {mismatches.length === 1 ? "a task" : `${mismatches.length} tasks`}:{" "}
          {mismatches.slice(0, 5).map((item, index) => (
            <span key={item.itemId}>
              {index > 0 ? ", " : ""}
              <Link href={`/orders/${item.orderId}#item-${item.itemId}`} className="font-medium underline">
                order #{item.orderNumber}
              </Link>
            </span>
          ))}
          . Open the order, mark the worker not paid, then pay it again.
        </div>
      ) : null}

      <WorkerPanel
        title="Earnings"
        description="Earned counts done items once their delivery is accepted, and items closed with pay. Calculated live."
        action={<PanelLink href="/finance/worker-payments">All payments</PanelLink>}
      >
        <div className="@container">
          <div className="grid @xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className={cn("flex flex-col justify-center gap-3 px-5 py-5 sm:px-6", owes && "bg-amber-50/70")}>
              <dl>
                <dt className={cn("text-[11px] font-medium uppercase tracking-wide", owes ? "text-amber-800" : "text-zinc-500")}>To pay</dt>
                <dd
                  className={cn(
                    "mt-1.5 text-[30px] font-semibold leading-tight tracking-[-0.02em] tabular-nums sm:text-[34px]",
                    owes ? "text-amber-950" : "text-zinc-950",
                  )}
                >
                  <Amounts byCurrency={toPay} />
                </dd>
              </dl>
              {canManage ? (
                <div>
                  <PayWorkerButton fixedWorker={worker}>Pay</PayWorkerButton>
                </div>
              ) : null}
            </div>
            <div className="border-t border-zinc-100 py-2 @xl:border-l @xl:border-t-0">
              <dl>
                <LedgerRow label="Earned, not yet paid" byCurrency={earnings.earnedByCurrency} />
                <LedgerRow label="Credit" byCurrency={earnings.creditByCurrency} />
                <LedgerRow label="Paid to date" byCurrency={earnings.paidByCurrency} />
              </dl>
              {outside.length > 0 ? (
                <p className="px-5 text-xs text-zinc-500 sm:px-6">
                  Includes {outside.map(([currency, amount]) => formatPay(amount, currency)).join(" + ")} marked paid on orders.
                </p>
              ) : null}
              <p className="mx-5 mt-2 border-t border-zinc-100 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500 sm:mx-6">
                Not in the balance
              </p>
              <dl>
                <LedgerRow label="Awaiting confirmation" byCurrency={earnings.awaitingByCurrency} />
                <LedgerRow label="In progress" byCurrency={earnings.inProgressByCurrency} />
              </dl>
            </div>
          </div>
        </div>
      </WorkerPanel>

      <WorkerPanel title="Payment history" description="Their tasks that carry pay, and the payments made to them.">
        <PaymentTabs
          tabs={[
            {
              key: "unpaid",
              label: "Unpaid",
              count: payItems.unpaid.total,
              note: hasCredit ? "Their credit is used first the next time these are paid." : undefined,
              action:
                canManage && payItems.unpaid.total > 0 ? (
                  <>
                    {offers.map((offer) => (
                      <UseCreditButton
                        key={offer.currency}
                        outsourcedWorkerId={workerId}
                        currency={offer.currency}
                        paid={offer.paid}
                        left={offer.left}
                        question={`Use ${offer.spent} of ${workerName}’s credit to mark ${offer.paid.length === 1 ? "1 task" : `${offer.paid.length} tasks`} paid?`}
                      />
                    ))}
                    <PayWorkerButton fixedWorker={worker} initialMode="tasks" size="sm" variant="secondary">
                      Pay tasks
                    </PayWorkerButton>
                  </>
                ) : undefined,
              rows: payItems.unpaid.rows.map((item) => <TaskPayRow key={item.id} item={item} />),
              empty: "No unpaid tasks.",
              more:
                payItems.unpaid.total > payItems.unpaid.rows.length ? (
                  <PanelLink href={`/orders?mode=items&outsourcedWorker=${workerId}&pay=unpaid`}>All unpaid on Orders</PanelLink>
                ) : undefined,
            },
            {
              key: "paid",
              label: "Paid",
              count: payItems.paid.total,
              rows: payItems.paid.rows.map((item) => <TaskPayRow key={item.id} item={item} />),
              empty: "No tasks paid yet.",
              more:
                payItems.paid.total > payItems.paid.rows.length ? (
                  <PanelLink href={`/orders?mode=items&outsourcedWorker=${workerId}&pay=paid`}>All paid on Orders</PanelLink>
                ) : undefined,
            },
            {
              key: "payments",
              label: "Payments",
              count: payments.total,
              rows: payments.rows.map((payment) => {
                const date = paymentDayFormat.format(payment.paymentDate);
                return (
                  <PaymentListItem
                    key={payment.id}
                    payment={payment}
                    title={date}
                    details={[payment.reference, payment.notes, `Recorded by ${payment.createdByName}`]}
                    receiptLabel={date}
                    action={
                      canManage ? (
                        <PayWorkerButton row={payment} fixedWorker={worker} variant="ghost" size="sm">
                          Edit
                        </PayWorkerButton>
                      ) : null
                    }
                  />
                );
              }),
              empty: "No payments recorded for this worker.",
              more:
                payments.total > payments.rows.length ? <PanelLink href="/finance/worker-payments">All payments</PanelLink> : undefined,
            },
          ]}
        />
      </WorkerPanel>
    </div>
  );
}

function TaskPayRow({ item }: { item: WorkerPayItemRow }) {
  const stage = PAY_STAGE[item.stage];
  const paidWith = item.paidWith.map((date) => paymentDayFormat.format(date));
  return (
    <PayRow
      title={
        <Link href={`/orders/${item.orderId}#item-${item.id}`} className="hover:text-indigo-600 hover:underline">
          #{item.orderNumber} · {item.serviceName}
        </Link>
      }
      detail={
        item.paidAt ? (
          paidWith.length > 0 ? (
            `Paid by the payment of ${[...new Set(paidWith)].join(" and ")}`
          ) : (
            `Paid outside payments · ${dayFormat.format(item.paidAt)}`
          )
        ) : (
          <StatusDot tone={stage.tone} label={stage.label} className="text-xs" />
        )
      }
      amount={item.amount}
      currency={item.currency}
    />
  );
}

function PayRow({ title, detail, amount, currency }: { title: ReactNode; detail: ReactNode; amount: number; currency: string }) {
  return (
    <li className="flex items-start justify-between gap-4 px-5 py-3 sm:px-6">
      <div className="min-w-0">
        <p className="break-words text-[13px] font-medium text-zinc-900">{title}</p>
        <div className="mt-0.5 break-words text-xs text-zinc-500">{detail}</div>
      </div>
      <div className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-zinc-900">
        <Amounts byCurrency={{ [currency]: amount }} />
      </div>
    </li>
  );
}

/** Money, one line per currency (never a blended total), with the currency code set smaller. */
function Amounts({ byCurrency }: { byCurrency: Record<string, number> }) {
  const entries = Object.entries(byCurrency);
  if (entries.length === 0) return <span className="text-zinc-400">—</span>;
  return entries.map(([currency, amount]) => (
    <span key={currency} className="block whitespace-nowrap">
      {amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
      <span className="text-[max(11px,0.5em)] font-medium tracking-normal opacity-60">{currency}</span>
    </span>
  ));
}

function LedgerRow({ label, byCurrency }: { label: string; byCurrency: Record<string, number> }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-2 sm:px-6">
      <dt className="text-[13px] text-zinc-600">{label}</dt>
      <dd className="text-right text-[15px] font-semibold tabular-nums text-zinc-900">
        <Amounts byCurrency={byCurrency} />
      </dd>
    </div>
  );
}
