import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CircleOff, Mail, Phone } from "lucide-react";
import { z } from "zod";

import { SetPasswordButton } from "@/components/admin/set-password-dialog";
import { PHONE_FLUSH } from "@/components/ui/card";
import { Breadcrumbs, SURFACE_CLASS } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { requirePermission } from "@/lib/auth/authorize";
import { getOutsourcedWorkerDetail } from "@/lib/outsourced-workers/queries";
import { cn } from "@/lib/utils";
import { isUuid, parseQuery } from "@/lib/validation/url-params";
import { OutsourcedWorkerActivationControl } from "./outsourced-worker-activation-control";
import { OutsourcedWorkerLoginControl } from "./outsourced-worker-login-control";
import { PaymentsTab } from "./payments-tab";
import { TabSkeleton } from "./tab-skeleton";
import { WorkerContactCard } from "./worker-contact-card";
import { RatesTab, WorkloadTab } from "./work-tabs";

export const metadata: Metadata = { title: "Outsourced worker" };

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "workload", label: "Workload" },
  { key: "rates", label: "Rates" },
  { key: "payments", label: "Payments" },
] as const;

const searchParamsSchema = z.object({ tab: z.enum(["workload", "rates", "payments"]).optional().catch(undefined) });

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Karachi",
});
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

/**
 * Outsourced worker profile. Redesigned 2026-12-28 (owner-directed: "more
 * sophisticated"): a profile header with the page's tabs, and whichever tab is
 * open under it: contact details, current workload, rates, or payments. Each
 * tab reads only its own data, so money is loaded only on Payments.
 *
 * No "Assigned" or "Rates set" counts at the top (owner's request), and no
 * separate portal access panel: status and invite sit in the header.
 */
export default async function OutsourcedWorkerDetailPage({
  params,
  searchParams,
}: PageProps<"/outsourced-workers/[id]">) {
  const actor = await requirePermission("outsourced_workers.view");
  const { id } = await params;
  // A malformed id (a truncated or hand-edited link) can't name a record: not found, not a 500.
  if (!isUuid(id)) notFound();

  const canEdit = actor.permissions.has("outsourced_workers.edit");
  const canSetPassword = actor.permissions.has("users.edit");
  const canViewPayments = actor.permissions.has("finance.worker_payments.view");
  const canManagePayments = actor.permissions.has("finance.worker_payments.manage");
  const query = parseQuery(searchParamsSchema, await searchParams);
  const tabs = TABS.filter((item) => item.key !== "payments" || canViewPayments);
  const tab = tabs.find((item) => item.key === query.tab)?.key ?? "overview";

  const worker = await getOutsourcedWorkerDetail(id);
  if (!worker) notFound();

  const portal = worker.invitePending
    ? ({ tone: "warning", label: "Portal invite pending" } as const)
    : worker.hasLogin
      ? ({ tone: "done", label: "Portal access enabled" } as const)
      : ({ tone: "neutral", label: worker.email ? "Not invited to the portal" : "Add an email to invite them to the portal" } as const);

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Workforce" },
          { label: "Outsourced Workers", href: "/outsourced-workers" },
          { label: worker.name },
        ]}
      />

      <div className="@container">
        <div className="space-y-4 md:space-y-6">
          {/* ── Who they are, and the tabs ────────────────────────────────── */}
          <section
            aria-label="Profile"
            className={cn(SURFACE_CLASS, PHONE_FLUSH, "overflow-hidden max-sm:-mt-5 max-md:border-t-0 sm:max-md:-mt-8")}
          >
            <header className="flex flex-col gap-4 px-5 py-5 sm:px-6 sm:py-6 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-start gap-4 sm:gap-5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-14 shrink-0 place-items-center rounded-[14px] text-lg font-semibold tracking-wide sm:size-16 sm:text-xl",
                    worker.isActive ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-600",
                  )}
                >
                  {initials(worker.name)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h1 className="min-w-0 break-words text-[24px] font-semibold leading-tight tracking-[-0.025em] text-zinc-950 sm:text-[28px]">
                      {worker.name}
                    </h1>
                    <StatusDot tone={worker.isActive ? "done" : "neutral"} label={worker.isActive ? "Active" : "Inactive"} />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-[13px] text-zinc-500">Outsourced worker · since {dateFormat.format(worker.createdAt).split(",")[0]}</p>
                    <StatusDot tone={portal.tone} label={portal.label} />
                  </div>
                  {worker.email || worker.phone ? (
                    <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-zinc-700">
                      {worker.email ? (
                        <a href={`mailto:${worker.email}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-indigo-600">
                          <Mail aria-hidden="true" className="size-3.5 shrink-0 text-zinc-400" />
                          <span className="break-all">{worker.email}</span>
                        </a>
                      ) : null}
                      {worker.phone ? (
                        <a href={`tel:${worker.phone}`} className="inline-flex items-center gap-1.5 tabular-nums hover:text-indigo-600">
                          <Phone aria-hidden="true" className="size-3.5 shrink-0 text-zinc-400" />
                          {worker.phone}
                        </a>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
                {canEdit ? (
                  <OutsourcedWorkerLoginControl
                    workerId={worker.id}
                    hasLogin={worker.hasLogin}
                    invitePending={worker.invitePending}
                    invitedAt={worker.invitedAt}
                    email={worker.email}
                  />
                ) : null}
                {canSetPassword && worker.loginUserId ? (
                  <SetPasswordButton userId={worker.loginUserId} name={worker.name} />
                ) : null}
                {canEdit ? <OutsourcedWorkerActivationControl workerId={worker.id} isActive={worker.isActive} /> : null}
              </div>
            </header>

            {!worker.isActive ? (
              <div className="flex items-start gap-3 border-t border-amber-200 bg-amber-50 px-5 py-3 sm:px-6">
                <CircleOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-[13px] font-medium text-amber-900">This worker is deactivated</p>
                  <p className="text-[13px] text-amber-800">They no longer appear in the assignment picker for new order items.</p>
                </div>
              </div>
            ) : null}

            <nav aria-label="Worker sections" className="flex gap-5 overflow-x-auto border-t border-zinc-100 px-5 sm:gap-7 sm:px-6">
              {tabs.map((item) => (
                <TabLink
                  key={item.key}
                  href={`/outsourced-workers/${worker.id}${item.key === "overview" ? "" : `?tab=${item.key}`}`}
                  active={tab === item.key}
                >
                  {item.label}
                </TabLink>
              ))}
            </nav>
          </section>

          <Suspense key={tab} fallback={<TabSkeleton />}>
            {tab === "overview" ? <WorkerContactCard worker={worker} canEdit={canEdit} /> : null}
            {tab === "workload" ? <WorkloadTab workerId={worker.id} /> : null}
            {tab === "rates" ? <RatesTab worker={worker} canEdit={canEdit} /> : null}
            {tab === "payments" ? <PaymentsTab workerId={worker.id} workerName={worker.name} canManage={canManagePayments} /> : null}
          </Suspense>
        </div>
      </div>
    </>
  );
}

function TabLink({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "border-b-2 py-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40",
        active ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
      )}
    >
      {children}
    </Link>
  );
}
