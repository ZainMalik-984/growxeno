import "server-only";

import { prisma } from "@/lib/db/prisma";

export type EmailAccountListRow = {
  id: string;
  email: string;
  hasPassword: boolean;
  hasTotpSecret: boolean;
  hasBackupCodes: boolean;
  recoveryEmail: string | null;
  createdAt: Date;
};

export async function listEmailAccounts(): Promise<EmailAccountListRow[]> {
  const rows = await prisma.emailAccount.findMany({
    select: {
      id: true,
      email: true,
      passwordEncrypted: true,
      totpSecretEncrypted: true,
      backupCodesEncrypted: true,
      recoveryEmail: { select: { email: true } },
      createdAt: true,
    },
    orderBy: { email: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    hasPassword: r.passwordEncrypted !== null,
    hasTotpSecret: r.totpSecretEncrypted !== null,
    hasBackupCodes: r.backupCodesEncrypted !== null,
    recoveryEmail: r.recoveryEmail?.email ?? null,
    createdAt: r.createdAt,
  }));
}

export type EmailAccountDetail = {
  id: string;
  email: string;
  phone: string | null;
  hasPassword: boolean;
  hasTotpSecret: boolean;
  hasBackupCodes: boolean;
  notes: string | null;
  recoveryEmailId: string | null;
  recoveryEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
  linkedFiverrAccounts: Array<{ id: string; name: string }>;
};

export async function getEmailAccountDetail(id: string): Promise<EmailAccountDetail | null> {
  const row = await prisma.emailAccount.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      passwordEncrypted: true,
      totpSecretEncrypted: true,
      backupCodesEncrypted: true,
      phone: true,
      notes: true,
      recoveryEmailId: true,
      recoveryEmail: { select: { email: true } },
      createdAt: true,
      updatedAt: true,
      fiverrAccounts: { select: { id: true, name: true }, orderBy: { name: "asc" } },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    hasPassword: row.passwordEncrypted !== null,
    hasTotpSecret: row.totpSecretEncrypted !== null,
    hasBackupCodes: row.backupCodesEncrypted !== null,
    phone: row.phone,
    notes: row.notes,
    recoveryEmailId: row.recoveryEmailId,
    recoveryEmail: row.recoveryEmail?.email ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    linkedFiverrAccounts: row.fiverrAccounts,
  };
}

/** Minimal list for selectors (recovery email picker, Fiverr account linker). */
export async function listEmailAccountOptions(): Promise<Array<{ id: string; email: string }>> {
  return prisma.emailAccount.findMany({
    select: { id: true, email: true },
    orderBy: { email: "asc" },
  });
}
