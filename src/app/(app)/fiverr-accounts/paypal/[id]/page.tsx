import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { requirePermission } from "@/lib/auth/authorize";
import { getPaypalDetail } from "@/lib/fiverr-buyer/queries";
import { isUuid } from "@/lib/validation/url-params";
import { PaypalForm } from "../paypal-form";
import { CredentialsSection } from "./credentials-section";
import { QrCodeSection } from "./qr-code-section";

export const metadata: Metadata = { title: "PayPal Account" };

export default async function PaypalDetailPage({ params }: PageProps<"/fiverr-accounts/paypal/[id]">) {
  const actor = await requirePermission("vvro_accounts.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const account = await getPaypalDetail(id);
  if (!account) notFound();

  const canManage = actor.permissions.has("vvro_accounts.manage");
  const canReveal = actor.permissions.has("vvro_accounts.credentials.view");

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "PayPal Accounts", href: "/fiverr-accounts/paypal" }, { label: account.email }]} />

      {/* Header */}
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-tight text-ink">{account.email}</h1>
          <div className="mt-1.5 flex items-center gap-3">
            <StatusDot
              tone={account.status === "ACTIVE" ? "done" : "danger"}
              label={account.status === "ACTIVE" ? "Active" : "Blocked"}
            />
            {account.assignedVvro && (
              <Link
                href={`/fiverr-accounts/vvro/${account.assignedVvro.id}`}
                className="flex items-center gap-1 text-[12px] text-zinc-400 hover:text-zinc-700 hover:underline"
              >
                <span>→</span>
                <span>{account.assignedVvro.label}</span>
              </Link>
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
              <PaypalForm
                mode="edit"
                accountId={account.id}
                initial={{ email: account.email, authMailEmail: account.authMailEmail ?? "" }}
              />
            ) : (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[13px]">
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">PayPal Email</dt>
                  <dd className="mt-1 text-ink">{account.email}</dd>
                </div>
                {account.authMailEmail && (
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">Auth Mail</dt>
                    <dd className="mt-1 text-ink">{account.authMailEmail}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-3">
          <CredentialsSection
            paypalId={account.id}
            hasPassword={account.hasPassword}
            hasAuthMailPassword={account.hasAuthMailPassword}
            hasTotpSecret={account.hasTotpSecret}
            canReveal={canReveal}
          />
          <QrCodeSection
            paypalId={account.id}
            initialUrl={account.qrCodeUrl}
            canManage={canManage}
          />
        </div>
      </div>
    </>
  );
}
