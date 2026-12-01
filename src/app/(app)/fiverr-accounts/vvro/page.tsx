import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Breadcrumbs, EmptyState, PageHeader, Section } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/authorize";
import { listVvroAccounts } from "@/lib/fiverr-buyer/queries";

export const metadata: Metadata = { title: "VVRO Accounts" };

export default async function VvroAccountsPage() {
  const actor = await requirePermission("vvro_accounts.view");
  const accounts = await listVvroAccounts();

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "VVRO Accounts" }]} />
      <PageHeader
        title="VVRO Accounts"
        description="Fiverr buyer profiles used for placing orders."
        actions={
          actor.permissions.has("vvro_accounts.manage") ? (
            <Link href="/fiverr-accounts/vvro/new" className={buttonVariants({ variant: "primary" })}>
              New VVRO
            </Link>
          ) : undefined
        }
      />

      <Section>
        {accounts.length === 0 ? (
          <EmptyState title="No VVRO accounts yet" description="Add one to get started." />
        ) : (
          <TableWrap>
            <Table>
              <caption className="sr-only">VVRO accounts</caption>
              <THead>
                <TR>
                  <TH>Label</TH>
                  <TH>Fiverr Email</TH>
                  <TH>Active PayPal</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {accounts.map((account) => (
                  <TR key={account.id}>
                    <TD>
                      <Link href={`/fiverr-accounts/vvro/${account.id}`} className="font-medium text-ink hover:underline">
                        {account.label}
                      </Link>
                    </TD>
                    <TD className="text-ink-muted">{account.fiverrEmail}</TD>
                    <TD className="text-ink-muted">{account.assignedPaypalEmail ?? <span className="text-ink-faint">—</span>}</TD>
                    <TD>
                      <StatusDot tone={account.isActive ? "done" : "neutral"} label={account.isActive ? "Active" : "Inactive"} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Section>
    </>
  );
}
