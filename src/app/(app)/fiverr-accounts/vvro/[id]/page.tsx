import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { requirePermission } from "@/lib/auth/authorize";
import { getVvroDetail, listAssignablePaypals } from "@/lib/fiverr-buyer/queries";
import { isUuid } from "@/lib/validation/url-params";
import { AssignedPaypalSection } from "./assigned-paypal-section";
import { RevealFiverrPassword } from "./reveal-fiverr-password";
import { VvroForm } from "../vvro-form";

export const metadata: Metadata = { title: "VVRO Account" };

const ACTION_LABEL: Record<string, string> = {
  assigned: "Assigned",
  unassigned: "Unassigned",
  blocked: "Blocked",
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
      <PageHeader
        title={account.label}
        description={!account.isActive ? "This account is deactivated." : undefined}
      />

      <div className="space-y-4">
        {/* Account details */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Account</h2>
            <StatusDot tone={account.isActive ? "done" : "neutral"} label={account.isActive ? "Active" : "Inactive"} />
          </div>
          <div className="p-5">
            {canManage ? (
              <VvroForm
                mode="edit"
                accountId={account.id}
                initial={{ label: account.label, fiverrEmail: account.fiverrEmail }}
              />
            ) : (
              <dl className="grid grid-cols-1 gap-x-5 gap-y-3 text-[13px] sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-zinc-500">Fiverr Email</dt>
                  <dd className="mt-0.5 text-ink">{account.fiverrEmail}</dd>
                </div>
              </dl>
            )}
            {canReveal && (
              <div className="mt-4 flex items-center gap-3">
                <span className="text-[12px] text-zinc-500">Fiverr Password</span>
                <RevealFiverrPassword accountId={account.id} hasSaved={account.hasFiverrPassword} />
              </div>
            )}
          </div>
        </div>

        {/* Active PayPal */}
        <AssignedPaypalSection
          vvroId={account.id}
          assignedPaypal={account.assignedPaypal}
          assignablePaypals={assignablePaypals}
          canManage={canManage}
        />

        {/* PayPal history */}
        {account.paypalHistory.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-white">
            <details>
              <summary className="cursor-pointer select-none border-b border-zinc-100 px-5 py-3 text-[13px] font-semibold text-ink hover:bg-zinc-50 open:border-b open:border-zinc-100">
                PayPal History ({account.paypalHistory.length})
              </summary>
              <div className="divide-y divide-zinc-100">
                {account.paypalHistory.map((event) => (
                  <div key={event.id} className="flex items-center justify-between gap-4 px-5 py-3 text-[12px]">
                    <div className="flex items-center gap-3">
                      <span
                        className={
                          event.action === "assigned"
                            ? "inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200"
                            : event.action === "blocked"
                              ? "inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-inset ring-red-200"
                              : "inline-flex rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                        }
                      >
                        {ACTION_LABEL[event.action] ?? event.action}
                      </span>
                      <span className="text-zinc-700">{event.paypalEmail}</span>
                    </div>
                    <div className="text-right text-zinc-400">
                      <div>{event.actorLabel}</div>
                      <div>{new Date(event.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </>
  );
}
