import "server-only";

import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";
import { prisma } from "@/lib/db/prisma";
import { serviceFailure as failure, type ServiceResult } from "@/lib/db/transaction";

export type { ServiceResult };

export async function createEmailAccount(
  actor: Actor,
  data: { email: string; phone?: string; notes?: string; recoveryEmailId?: string },
): Promise<ServiceResult<{ id: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  const existing = await prisma.emailAccount.findUnique({ where: { email: data.email }, select: { id: true } });
  if (existing) return failure("An email account with this address already exists");

  const account = await prisma.emailAccount.create({
    data: { email: data.email, phone: data.phone ?? null, notes: data.notes ?? null, recoveryEmailId: data.recoveryEmailId ?? null },
    select: { id: true },
  });

  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.created",
    entityType: "EmailAccount",
    entityId: account.id,
    summary: `${actor.user.fullName} added email account ${data.email}`,
    newValue: { email: data.email },
  });
  return { ok: true, data: { id: account.id } };
}

export async function updateEmailAccount(
  actor: Actor,
  accountId: string,
  data: { email?: string; phone?: string | null; notes?: string | null; recoveryEmailId?: string | null },
): Promise<ServiceResult<{ message: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  if (data.email) {
    const conflict = await prisma.emailAccount.findFirst({ where: { email: data.email, NOT: { id: accountId } }, select: { id: true } });
    if (conflict) return failure("Another account already uses this email");
  }

  if (data.recoveryEmailId === accountId) {
    return failure("An account cannot be its own recovery email");
  }

  await prisma.emailAccount.update({ where: { id: accountId }, data });
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.updated",
    entityType: "EmailAccount",
    entityId: accountId,
    summary: `${actor.user.fullName} updated email account`,
    newValue: data as { [k: string]: string | null | undefined },
  });
  return { ok: true, data: { message: "Saved" } };
}

export async function deleteEmailAccount(actor: Actor, accountId: string): Promise<ServiceResult<{ message: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  const row = await prisma.emailAccount.findUnique({ where: { id: accountId }, select: { email: true } });
  await prisma.emailAccount.delete({ where: { id: accountId } });
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.deleted",
    entityType: "EmailAccount",
    entityId: accountId,
    summary: `${actor.user.fullName} deleted email account ${row?.email ?? accountId}`,
  });
  return { ok: true, data: { message: "Email account deleted" } };
}

// ── Credential helpers ──────────────────────────────────────────────────────

export type CredentialField = "passwordEncrypted" | "totpSecretEncrypted" | "backupCodesEncrypted";

const FIELD_LABEL: Record<CredentialField, string> = {
  passwordEncrypted: "Password",
  totpSecretEncrypted: "2FA secret",
  backupCodesEncrypted: "Backup codes",
};

export async function setCredential(
  actor: Actor,
  accountId: string,
  field: CredentialField,
  value: string,
): Promise<ServiceResult<{ message: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  const encrypted = encryptSecret(value);
  await prisma.emailAccount.update({ where: { id: accountId }, data: { [field]: encrypted } });
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.credential_set",
    entityType: "EmailAccount",
    entityId: accountId,
    summary: `${actor.user.fullName} set ${FIELD_LABEL[field]}`,
    newValue: { field: FIELD_LABEL[field] },
  });
  return { ok: true, data: { message: `${FIELD_LABEL[field]} saved` } };
}

export async function revealCredential(
  actor: Actor,
  accountId: string,
  field: CredentialField,
): Promise<ServiceResult<{ value: string }>> {
  if (!actor.permissions.has("email_accounts.view")) return failure("Permission denied");

  const row = await prisma.emailAccount.findUnique({ where: { id: accountId }, select: { email: true, [field]: true } });
  const encrypted = (row as Record<string, unknown> | null)?.[field] as string | null | undefined;
  if (!row || !encrypted) return failure("No value saved");

  const value = decryptSecret(encrypted);
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.credential_revealed",
    entityType: "EmailAccount",
    entityId: accountId,
    summary: `${actor.user.fullName} revealed ${FIELD_LABEL[field]} for email account ${row.email}`,
    newValue: { field },
  });
  return { ok: true, data: { value } };
}

export async function clearCredential(
  actor: Actor,
  accountId: string,
  field: CredentialField,
): Promise<ServiceResult<{ message: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  await prisma.emailAccount.update({ where: { id: accountId }, data: { [field]: null } });
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "email_account.credential_cleared",
    entityType: "EmailAccount",
    entityId: accountId,
    summary: `${actor.user.fullName} cleared ${FIELD_LABEL[field]}`,
    newValue: { field: FIELD_LABEL[field] },
  });
  return { ok: true, data: { message: `${FIELD_LABEL[field]} removed` } };
}

// ── Fiverr account linking ──────────────────────────────────────────────────

export async function linkFiverrAccount(
  actor: Actor,
  fiverrAccountId: string,
  emailAccountId: string | null,
): Promise<ServiceResult<{ message: string }>> {
  if (!actor.permissions.has("email_accounts.manage")) return failure("Permission denied");

  await prisma.fiverrAccount.update({ where: { id: fiverrAccountId }, data: { emailAccountId } });
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "fiverr_account.email_account_linked",
    entityType: "FiverrAccount",
    entityId: fiverrAccountId,
    summary: emailAccountId
      ? `${actor.user.fullName} linked email account`
      : `${actor.user.fullName} unlinked email account`,
    newValue: { emailAccountId },
  });
  return { ok: true, data: { message: emailAccountId ? "Email account linked" : "Email account unlinked" } };
}
