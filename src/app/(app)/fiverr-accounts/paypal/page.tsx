import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Breadcrumbs, EmptyState, PageHeader, Section } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/authorize";
import { listPaypalAccounts } from "@/lib/fiverr-buyer/queries";

export const metadata: Metadata = { title: "PayPal Accounts" };

const TABS = [
  { label: "Active", value: "active" },
  { label: "Unassigned", value: "unassigned" },
  { label: "Blocked", value: "blocked" },
] as const;

type TabValue = "active" | "unassigned" | "blocked";

export default async function PaypalAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const actor = await requirePermission("vvro_accounts.view");
  const { tab } = await searchParams;
  const activeTab: TabValue =
    tab === "unassigned" ? "unassigned" : tab === "blocked" ? "blocked" : "active";

  const accounts = await listPaypalAccounts(activeTab);

  return (
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "PayPal Accounts" }]} />
      <PageHeader
        title="PayPal Accounts"
        description="PayPal accounts linked to VVRO buyer profiles."
        actions={
          actor.permissions.has("vvro_accounts.manage") ? (
            <Link href="/fiverr-accounts/paypal/new" className={buttonVariants({ variant: "primary" })}>
              New PayPal
            </Link>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-zinc-200">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/fiverr-accounts/paypal${t.value === "active" ? "" : `?tab=${t.value}`}`}
            className={[
              "px-3 py-2 text-[13px] font-medium transition-colors",
              activeTab === t.value
                ? "border-b-2 border-zinc-900 text-zinc-900"
                : "text-zinc-500 hover:text-zinc-700",
            ].join(" ")}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <Section>
        {accounts.length === 0 ? (
          <EmptyState
            title={`No ${activeTab} PayPal accounts`}
            description={activeTab === "unassigned" ? "All active accounts are assigned." : ""}
          />
        ) : (
          <TableWrap>
            <Table>
              <caption className="sr-only">PayPal accounts</caption>
              <THead>
                <TR>
                  <TH>Email</TH>
                  <TH>Auth Mail</TH>
                  <TH>Assigned VVRO</TH>
                  <TH>2FA</TH>
                  <TH>QR</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {accounts.map((account) => (
                  <TR key={account.id}>
                    <TD>
                      <Link href={`/fiverr-accounts/paypal/${account.id}`} className="font-medium text-ink hover:underline">
                        {account.email}
                      </Link>
                    </TD>
                    <TD className="text-ink-muted">{account.authMailEmail ?? <span className="text-ink-faint">—</span>}</TD>
                    <TD className="text-ink-muted">{account.assignedVvroLabel ?? <span className="text-ink-faint">—</span>}</TD>
                    <TD>
                      {account.hasTotpSecret ? (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">Set</span>
                      ) : (
                        <span className="text-ink-faint text-[12px]">—</span>
                      )}
                    </TD>
                    <TD>
                      {account.hasQrCode ? (
                        <span className="inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-inset ring-blue-200">Set</span>
                      ) : (
                        <span className="text-ink-faint text-[12px]">—</span>
                      )}
                    </TD>
                    <TD>
                      <StatusDot
                        tone={account.status === "ACTIVE" ? "done" : "danger"}
                        label={account.status === "ACTIVE" ? "Active" : "Blocked"}
                      />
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
