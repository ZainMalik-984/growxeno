import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { requirePermission } from "@/lib/auth/authorize";
import { getVvroDetail, listAssignablePaypals } from "@/lib/fiverr-buyer/queries";
import { isUuid } from "@/lib/validation/url-params";
import { AssignedPaypalSection } from "./assigned-paypal-section";
import { RevealFiverrPassword } from "./reveal-fiverr-password";
import { VvroForm } from "../vvro-form";

export const metadata: Metadata = { title: "VVRO Account" };

const ACTION_BADGE: Record<string, string> = {
  assigned: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  blocked:  "bg-red-50 text-red-700 ring-red-200",
  unassigned: "bg-zinc-100 text-zinc-600 ring-zinc-200",
};
const ACTION_LABEL: Record<string, string> = {
  assigned: "Assigned",
  blocked: "Blocked",
  unassigned: "Unassigned",
};

export default async function VvroDetailPage({ params }: PageProps<"/fiverr-accounts/vvro/[id]">) {
  const actor = await requirePermission("vvro_accounts.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [account, assignablePaypals] = await Promise.all([
    getVvroDetail(id),
    listAssignablePaypals(),
  ]);
  if (!account) notFound();

  const canManage = actor.permissions.has("vvro_accounts.manage");
  const canReveal = actor.permissions.has("vvro_accounts.credentials.view");

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "VVRO Accounts", href: "/fiverr-accounts/vvro" }, { label: account.label }]} />

      {/* Header */}
      <div className="mb-5 flex items-start gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{account.label}</h1>
          <div className="mt-1.5 flex items-center gap-3">
            <StatusDot
              tone={account.isActive ? "done" : "neutral"}
              label={account.isActive ? "Active" : "Inactive"}
            />
            {!account.isActive && (
              <span className="text-[12px] text-zinc-400">This account is deactivated.</span>
            )}
          </div>
        </div>
      </div>

      {/* Two-column layout */}
      <div className="grid gap-4 lg:grid-cols-[1fr_272px] items-start">
        {/* Account form */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="border-b border-zinc-100 px-5 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Account details</span>
          </div>
          <div className="p-5">
            {canManage ? (
              <VvroForm
                mode="edit"
                accountId={account.id}
                initial={{ label: account.label, fiverrEmail: account.fiverrEmail }}
              />
            ) : (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[13px]">
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">Label</dt>
                  <dd className="mt-1 text-ink">{account.label}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">Fiverr Email</dt>
                  <dd className="mt-1 text-ink">{account.fiverrEmail}</dd>
                </div>
              </dl>
            )}

            {canReveal && (
              <div className="mt-4 border-t border-zinc-100 pt-3">
                <div className="flex items-center gap-3">
                  <span className="w-[80px] shrink-0 text-[11px] text-zinc-500">Password</span>
                  <RevealFiverrPassword accountId={account.id} hasSaved={account.hasFiverrPassword} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-3">
          <AssignedPaypalSection
            vvroId={account.id}
            assignedPaypal={account.assignedPaypal}
            assignablePaypals={assignablePaypals}
            canManage={canManage}
          />

          {account.paypalHistory.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <details>
                <summary className="flex cursor-pointer select-none items-center justify-between border-b border-zinc-100 px-4 py-3 hover:bg-zinc-50/60 open:border-zinc-100">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                    History
                  </span>
                  <span className="text-[11px] text-zinc-300">{account.paypalHistory.length}</span>
                </summary>
                <div className="divide-y divide-zinc-100">
                  {account.paypalHistory.map((event) => (
                    <div key={event.id} className="flex items-center gap-2 px-4 py-2">
                      <span
                        className={`inline-flex shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-inset ${ACTION_BADGE[event.action] ?? ACTION_BADGE.unassigned}`}
                      >
                        {ACTION_LABEL[event.action] ?? event.action}
                      </span>
                      <span className="flex-1 truncate text-[11px] text-zinc-600">{event.paypalEmail}</span>
                      <span className="shrink-0 text-[10px] text-zinc-400">
                        {new Date(event.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" })}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
