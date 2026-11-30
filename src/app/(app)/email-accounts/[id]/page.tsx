import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs, PageHeader } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { getEmailAccountDetail, listEmailAccountOptions } from "@/lib/email-accounts/queries";
import { isUuid } from "@/lib/validation/url-params";
import { EmailAccountForm } from "../email-account-form";
import { CredentialField } from "./credential-field";
import { DeleteEmailAccount } from "./delete-email-account";

export const metadata: Metadata = { title: "Email account" };

export default async function EmailAccountDetailPage({ params }: PageProps<"/email-accounts/[id]">) {
  const actor = await requirePermission("email_accounts.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [account, options] = await Promise.all([
    getEmailAccountDetail(id),
    listEmailAccountOptions(),
  ]);
  if (!account) notFound();

  const canManage = actor.permissions.has("email_accounts.manage");
  const canReveal = actor.permissions.has("email_accounts.view");

  return (
    <div className="mx-auto max-w-2xl">
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "Email Accounts", href: "/email-accounts" }, { label: account.email }]} />
      <PageHeader title={account.email} />

      <div className="space-y-4">
        {/* Account details card */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="border-b border-zinc-100 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Account</h2>
          </div>
          <div className="p-5">
            <EmailAccountForm
              mode="edit"
              accountId={account.id}
              initial={{ email: account.email, phone: account.phone, notes: account.notes, recoveryEmailId: account.recoveryEmailId }}
              emailAccountOptions={options.filter((o) => o.id !== account.id)}
              canManage={canManage}
            />
          </div>
        </div>

        {/* Credentials card */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Credentials</h2>
            <span className="flex items-center gap-1 text-[11px] text-zinc-400">
              <svg viewBox="0 0 16 16" className="size-3" fill="none">
                <rect x="3" y="7" width="10" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              AES-256-GCM encrypted
            </span>
          </div>
          <div className="divide-y divide-zinc-100 px-5">
            <CredentialField
              accountId={account.id}
              field="passwordEncrypted"
              label="Password"
              hasSaved={account.hasPassword}
              canManage={canManage}
              canReveal={canReveal}
            />
            <CredentialField
              accountId={account.id}
              field="totpSecretEncrypted"
              label="2FA secret"
              hint="The base32 key shown when setting up 2-Step Verification (not a one-time code)"
              hasSaved={account.hasTotpSecret}
              canManage={canManage}
              canReveal={canReveal}
            />
            <CredentialField
              accountId={account.id}
              field="backupCodesEncrypted"
              label="Backup codes"
              hint="Paste all backup codes as provided by Google (one per line or space-separated)"
              multiline
              hasSaved={account.hasBackupCodes}
              canManage={canManage}
              canReveal={canReveal}
            />
          </div>
        </div>

        {/* Linked Fiverr accounts */}
        {account.linkedFiverrAccounts.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-100 px-5 py-3">
              <h2 className="text-[13px] font-semibold text-ink">Linked Fiverr accounts</h2>
            </div>
            <div className="flex flex-wrap gap-2 p-5">
              {account.linkedFiverrAccounts.map((fa) => (
                <Link
                  key={fa.id}
                  href={`/fiverr-accounts/${fa.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-[12px] font-medium text-ink hover:border-zinc-300 hover:bg-zinc-100"
                >
                  {fa.name}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Danger zone */}
        {canManage && (
          <div className="rounded-xl border border-red-100 bg-white">
            <div className="border-b border-red-100 px-5 py-3">
              <h2 className="text-[13px] font-semibold text-red-600">Danger zone</h2>
            </div>
            <div className="p-5">
              <DeleteEmailAccount accountId={account.id} email={account.email} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
