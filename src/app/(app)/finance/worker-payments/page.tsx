import type { Metadata } from "next";
import { z } from "zod";

import { PaymentListItem } from "@/components/finance/payment-list-item";
import { PayWorkerButton } from "@/components/finance/pay-worker-button";
import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
import { Pagination } from "@/components/ui/pagination";
import { requirePermission } from "@/lib/auth/authorize";
import { FINANCE_PAGE_SIZE, listPayableStaff, listPayableWorkers, listWorkerPayments, MAX_PAGE_SIZE } from "@/lib/finance/queries";
import { parseQuery } from "@/lib/validation/url-params";

export const metadata: Metadata = { title: "Worker Payments" };

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const searchParamsSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).catch(FINANCE_PAGE_SIZE),
});

export default async function WorkerPaymentsPage({ searchParams }: PageProps<"/finance/worker-payments">) {
  const actor = await requirePermission("finance.worker_payments.view");
  const raw = await searchParams;
  const params = parseQuery(searchParamsSchema, raw);

  const canManage = actor.permissions.has("finance.worker_payments.manage");

  const [result, workers, outsourcedWorkers] = await Promise.all([
    listWorkerPayments({ page: params.page, pageSize: params.size }),
    listPayableStaff(),
    listPayableWorkers(),
  ]);

  const buildHref = (target: number) => (target > 1 ? `/finance/worker-payments?page=${target}` : "/finance/worker-payments");

  return (
    <>
      <Breadcrumbs items={[{ label: "Finance" }, { label: "Worker Payments" }]} />
      <PageHeader
        title="Worker Payments"
        description="Money paid to workers, with receipts. A payment to an outsourced worker marks the tasks it covers; what is left over is their credit."
        actions={
          canManage ? (
            <PayWorkerButton workers={workers} outsourcedWorkers={outsourcedWorkers}>
              Add payment
            </PayWorkerButton>
          ) : undefined
        }
      />

      <Section title="History">
        {result.rows.length === 0 ? (
          <p className="text-[13px] text-ink-faint">No payments recorded yet.</p>
        ) : (
          <>
            <ul aria-label="Worker payments" className="-mx-5 divide-y divide-zinc-100 border-y border-zinc-100 sm:-mx-6">
              {result.rows.map((row) => {
                const date = dateFormat.format(row.paymentDate);
                return (
                  <PaymentListItem
                    key={row.id}
                    payment={row}
                    title={row.workerName}
                    details={[date, row.reference, row.notes, `Recorded by ${row.createdByName}`]}
                    receiptLabel={`${row.workerName}, ${date}`}
                    action={
                      canManage ? (
                        <PayWorkerButton row={row} workers={workers} outsourcedWorkers={outsourcedWorkers} variant="ghost" size="sm">
                          Edit
                        </PayWorkerButton>
                      ) : null
                    }
                  />
                );
              })}
            </ul>
            <Pagination page={result.page} pageCount={result.pageCount} total={result.total} itemLabel="payment" buildHref={buildHref} />
          </>
        )}
      </Section>
    </>
  );
}
