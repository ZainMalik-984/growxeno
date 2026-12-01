import type { Metadata } from "next";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
import { requirePermission } from "@/lib/auth/authorize";
import { VvroForm } from "../vvro-form";

export const metadata: Metadata = { title: "New VVRO" };

export default async function NewVvroPage() {
  await requirePermission("vvro_accounts.manage");

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "VVRO Accounts", href: "/fiverr-accounts/vvro" }, { label: "New" }]} />
      <PageHeader title="New VVRO Account" />
      <Section>
        <VvroForm mode="create" />
      </Section>
    </>
  );
}
