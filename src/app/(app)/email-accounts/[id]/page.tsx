import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs, PageHeader, Section } from "@/components/ui/page";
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
    <>
      <Breadcrumbs items={[{ label: "Fiverr" }, { label: "Email Accounts", href: "/email-accounts" }, { label: account.email }]} />
      <PageHeader title={account.email} />

      <Section title="Account">
        <EmailAccountForm
          mode="edit"
          accountId={account.id}
          initial={{ email: account.email, phone: account.phone, notes: account.notes, recoveryEmailId: account.recoveryEmailId }}
          emailAccountOptions={options.filter((o) => o.id !== account.id)}
          canManage={canManage}
        />
      </Section>

      <Section title="Credentials">
        <p className="mb-4 text-[12px] text-zinc-500">All values are encrypted with AES-256-GCM before storage and never logged.</p>
        <div className="space-y-3">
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
      </Section>

      {account.linkedFiverrAccounts.length > 0 && (
        <Section title="Linked Fiverr accounts">
          <ul className="space-y-1">
            {account.linkedFiverrAccounts.map((fa) => (
              <li key={fa.id}>
                <Link href={`/fiverr-accounts/${fa.id}`} className="text-[13px] text-ink hover:underline">
                  {fa.name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {canManage && (
        <Section title="Danger zone">
          <DeleteEmailAccount accountId={account.id} email={account.email} />
        </Section>
      )}
    </>
  );
}
