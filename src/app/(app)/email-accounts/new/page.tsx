import type { Metadata } from "next";

import { Breadcrumbs, PageHeader } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { listEmailAccountOptions } from "@/lib/email-accounts/queries";
import { EmailAccountForm } from "../email-account-form";

export const metadata: Metadata = { title: "New email account" };

export default async function NewEmailAccountPage() {
  await requirePermission("email_accounts.manage");
  const options = await listEmailAccountOptions();

  return (
    <div className="mx-auto max-w-2xl">
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "Email Accounts", href: "/email-accounts" }, { label: "New" }]} />
      <PageHeader title="New email account" />
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 px-5 py-3">
          <h2 className="text-[13px] font-semibold text-ink">Account details</h2>
          <p className="mt-0.5 text-[12px] text-zinc-400">Credentials can be added after the account is created.</p>
        </div>
        <div className="p-5">
          <EmailAccountForm mode="create" emailAccountOptions={options} />
        </div>
      </div>
    </div>
  );
}
