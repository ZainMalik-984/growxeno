import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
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
      <PageHeader title={account.email} />

      <div className="space-y-4">
        {/* Account card */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Account</h2>
            <div className="flex items-center gap-3">
              {account.assignedVvro && (
                <Link
                  href={`/fiverr-accounts/vvro/${account.assignedVvro.id}`}
                  className="text-[12px] text-zinc-500 hover:text-zinc-800 hover:underline"
                >
                  Assigned to {account.assignedVvro.label}
                </Link>
              )}
              <StatusDot
                tone={account.status === "ACTIVE" ? "done" : "danger"}
                label={account.status === "ACTIVE" ? "Active" : "Blocked"}
              />
            </div>
          </div>
          <div className="p-5">
            {canManage ? (
              <PaypalForm
                mode="edit"
                accountId={account.id}
                initial={{ email: account.email, authMailEmail: account.authMailEmail ?? "" }}
              />
            ) : (
              <dl className="grid grid-cols-1 gap-x-5 gap-y-3 text-[13px] sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-zinc-500">PayPal Email</dt>
                  <dd className="mt-0.5 text-ink">{account.email}</dd>
                </div>
                {account.authMailEmail && (
                  <div>
                    <dt className="text-xs text-zinc-500">Auth Mail Email</dt>
                    <dd className="mt-0.5 text-ink">{account.authMailEmail}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </div>

        {/* Credentials */}
        <CredentialsSection
          paypalId={account.id}
          hasPassword={account.hasPassword}
          hasAuthMailPassword={account.hasAuthMailPassword}
          hasTotpSecret={account.hasTotpSecret}
          canReveal={canReveal}
        />

        {/* QR Code */}
        <QrCodeSection
          paypalId={account.id}
          initialUrl={account.qrCodeUrl}
          canManage={canManage}
        />
      </div>

      {/* Unused section spacer for layout */}
      <Section />
    </>
  );
}
