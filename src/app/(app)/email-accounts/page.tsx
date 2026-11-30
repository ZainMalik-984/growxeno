import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { listEmailAccounts } from "@/lib/email-accounts/queries";

export const metadata: Metadata = { title: "Email Accounts" };

function CredBadge({ saved, label }: { saved: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
        saved
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
          : "bg-zinc-100 text-zinc-400"
      }`}
    >
      <span className={`size-1.5 rounded-full ${saved ? "bg-emerald-500" : "bg-zinc-300"}`} />
      {label}
    </span>
  );
}

export default async function EmailAccountsPage() {
  const actor = await requirePermission("email_accounts.view");
  const accounts = await listEmailAccounts();
  const canManage = actor.permissions.has("email_accounts.manage");

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "Email Accounts" }]} />
      <PageHeader
        title="Email Accounts"
        description="Encrypted credential vault for Fiverr-linked Gmail accounts."
        actions={
          canManage ? (
            <Link href="/email-accounts/new" className={buttonVariants({ variant: "primary" })}>
              New account
            </Link>
          ) : undefined
        }
      />

      {accounts.length === 0 ? (
        <EmptyState title="No email accounts yet" description="Add one to store credentials for a Fiverr-linked Gmail." />
      ) : (
        <div className="space-y-2">
          {accounts.map((account) => (
            <Link
              key={account.id}
              href={`/email-accounts/${account.id}`}
              className="group flex items-center gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
            >
              {/* email */}
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[13px] font-medium text-ink group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                  {account.email}
                </p>
                {account.recoveryEmail && (
                  <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                    Recovery: {account.recoveryEmail}
                  </p>
                )}
              </div>

              {/* credential badges */}
              <div className="flex shrink-0 items-center gap-1.5">
                <CredBadge saved={account.hasPassword} label="pwd" />
                <CredBadge saved={account.hasTotpSecret} label="2FA" />
                <CredBadge saved={account.hasBackupCodes} label="backup" />
              </div>

              {/* chevron */}
              <svg className="size-4 shrink-0 text-zinc-300 group-hover:text-zinc-400" viewBox="0 0 16 16" fill="none">
                <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
