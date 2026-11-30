import type { Metadata } from "next";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { listEmailAccountOptions } from "@/lib/email-accounts/queries";
import { EmailAccountForm } from "../email-account-form";

export const metadata: Metadata = { title: "New email account" };

export default async function NewEmailAccountPage() {
  await requirePermission("email_accounts.manage");
  const options = await listEmailAccountOptions();

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "Email Accounts", href: "/email-accounts" }, { label: "New" }]} />
      <PageHeader title="New email account" description="All credentials are encrypted with AES-256-GCM before being stored." />
      <Section>
        <EmailAccountForm mode="create" emailAccountOptions={options} />
      </Section>
    </>
  );
}
