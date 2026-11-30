import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Breadcrumbs, EmptyState, PageHeader, Section } from "@/components/ui/page";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/authorize";
import { listEmailAccounts } from "@/lib/email-accounts/queries";
import { CheckCircle, XCircle } from "lucide-react";

export const metadata: Metadata = { title: "Email Accounts" };

function CredentialIndicator({ saved }: { saved: boolean }) {
  return saved ? (
    <CheckCircle className="size-3.5 text-green-600" />
  ) : (
    <XCircle className="size-3.5 text-zinc-300" />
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
        description="Encrypted credential store for email accounts linked to Fiverr profiles."
        actions={
          canManage ? (
            <Link href="/email-accounts/new" className={buttonVariants({ variant: "primary" })}>
              New account
            </Link>
          ) : undefined
        }
      />

      <Section>
        {accounts.length === 0 ? (
          <EmptyState title="No email accounts yet" description="Add one to store credentials for a Fiverr-linked Gmail." />
        ) : (
          <TableWrap>
            <Table>
              <caption className="sr-only">Email accounts</caption>
              <THead>
                <TR>
                  <TH>Email</TH>
                  <TH className="text-center">Password</TH>
                  <TH className="text-center">2FA</TH>
                  <TH className="text-center">Backup codes</TH>
                  <TH>Recovery email</TH>
                </TR>
              </THead>
              <TBody>
                {accounts.map((account) => (
                  <TR key={account.id}>
                    <TD>
                      <Link href={`/email-accounts/${account.id}`} className="font-medium text-ink hover:underline">
                        {account.email}
                      </Link>
                    </TD>
                    <TD className="text-center">
                      <CredentialIndicator saved={account.hasPassword} />
                    </TD>
                    <TD className="text-center">
                      <CredentialIndicator saved={account.hasTotpSecret} />
                    </TD>
                    <TD className="text-center">
                      <CredentialIndicator saved={account.hasBackupCodes} />
                    </TD>
                    <TD className="text-ink-muted text-[13px]">
                      {account.recoveryEmail ?? <span className="text-ink-faint">—</span>}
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
