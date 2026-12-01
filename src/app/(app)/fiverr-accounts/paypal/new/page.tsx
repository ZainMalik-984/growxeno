import type { Metadata } from "next";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { PaypalForm } from "../paypal-form";

export const metadata: Metadata = { title: "New PayPal Account" };

export default async function NewPaypalPage() {
  await requirePermission("vvro_accounts.manage");

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "PayPal Accounts", href: "/fiverr-accounts/paypal" }, { label: "New" }]} />
      <PageHeader title="New PayPal Account" />
      <Section>
        <PaypalForm mode="create" />
      </Section>
    </>
  );
}
