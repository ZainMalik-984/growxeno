import "server-only";

import { prisma } from "@/lib/db/prisma";

export type VvroListRow = {
  id: string;
  label: string;
  fiverrEmail: string;
  isActive: boolean;
  assignedPaypalEmail: string | null;
};

export async function listVvroAccounts(): Promise<VvroListRow[]> {
  const rows = await prisma.vvroAccount.findMany({
    orderBy: { label: "asc" },
    select: {
      id: true,
      label: true,
      fiverrEmail: true,
      isActive: true,
      paypalAccounts: {
        where: { vvroAccountId: { not: null }, status: "ACTIVE" },
        select: { email: true },
        take: 1,
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    fiverrEmail: r.fiverrEmail,
    isActive: r.isActive,
    assignedPaypalEmail: r.paypalAccounts[0]?.email ?? null,
  }));
}

export type VvroPaypalEventRow = {
  id: string;
  action: string;
  actorLabel: string;
  paypalEmail: string;
  createdAt: Date;
};

export type VvroDetail = {
  id: string;
  label: string;
  fiverrEmail: string;
  hasFiverrPassword: boolean;
  isActive: boolean;
  assignedPaypal: { id: string; email: string; qrCodeUrl: string | null } | null;
  paypalHistory: VvroPaypalEventRow[];
};

export async function getVvroDetail(id: string): Promise<VvroDetail | null> {
  const account = await prisma.vvroAccount.findUnique({
    where: { id },
    select: {
      id: true,
      label: true,
      fiverrEmail: true,
      fiverrPasswordEncrypted: true,
      isActive: true,
      paypalAccounts: {
        where: { vvroAccountId: { not: null }, status: "ACTIVE" },
        select: { id: true, email: true, qrCodeUrl: true },
        take: 1,
      },
      paypalEvents: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          action: true,
          actorLabel: true,
          createdAt: true,
          paypalAccount: { select: { email: true } },
        },
      },
    },
  });
  if (!account) return null;

  return {
    id: account.id,
    label: account.label,
    fiverrEmail: account.fiverrEmail,
    hasFiverrPassword: account.fiverrPasswordEncrypted !== null,
    isActive: account.isActive,
    assignedPaypal: account.paypalAccounts[0] ?? null,
    paypalHistory: account.paypalEvents.map((e) => ({
      id: e.id,
      action: e.action,
      actorLabel: e.actorLabel,
      paypalEmail: e.paypalAccount.email,
      createdAt: e.createdAt,
    })),
  };
}

export type PaypalListRow = {
  id: string;
  email: string;
  authMailEmail: string | null;
  status: "ACTIVE" | "BLOCKED";
  hasPassword: boolean;
  hasTotpSecret: boolean;
  hasQrCode: boolean;
  assignedVvroLabel: string | null;
};

export async function listPaypalAccounts(
  filter: "active" | "unassigned" | "blocked",
): Promise<PaypalListRow[]> {
  const where =
    filter === "active"
      ? { status: "ACTIVE" as const }
      : filter === "unassigned"
        ? { status: "ACTIVE" as const, vvroAccountId: null }
        : { status: "BLOCKED" as const };

  const rows = await prisma.paypalAccount.findMany({
    where,
    orderBy: { email: "asc" },
    select: {
      id: true,
      email: true,
      authMailEmail: true,
      status: true,
      passwordEncrypted: true,
      totpSecretEncrypted: true,
      qrCodeUrl: true,
      vvroAccount: { select: { label: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    authMailEmail: r.authMailEmail,
    status: r.status,
    hasPassword: r.passwordEncrypted !== null,
    hasTotpSecret: r.totpSecretEncrypted !== null,
    hasQrCode: r.qrCodeUrl !== null,
    assignedVvroLabel: r.vvroAccount?.label ?? null,
  }));
}

export type PaypalDetail = {
  id: string;
  email: string;
  authMailEmail: string | null;
  status: "ACTIVE" | "BLOCKED";
  hasPassword: boolean;
  hasAuthMailPassword: boolean;
  hasTotpSecret: boolean;
  qrCodeUrl: string | null;
  assignedVvro: { id: string; label: string } | null;
};

export async function getPaypalDetail(id: string): Promise<PaypalDetail | null> {
  const p = await prisma.paypalAccount.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      authMailEmail: true,
      status: true,
      passwordEncrypted: true,
      authMailPasswordEncrypted: true,
      totpSecretEncrypted: true,
      qrCodeUrl: true,
      vvroAccount: { select: { id: true, label: true } },
    },
  });
  if (!p) return null;
  return {
    id: p.id,
    email: p.email,
    authMailEmail: p.authMailEmail,
    status: p.status,
    hasPassword: p.passwordEncrypted !== null,
    hasAuthMailPassword: p.authMailPasswordEncrypted !== null,
    hasTotpSecret: p.totpSecretEncrypted !== null,
    qrCodeUrl: p.qrCodeUrl,
    assignedVvro: p.vvroAccount ?? null,
  };
}

export type AssignablePaypal = { id: string; email: string };

export async function listAssignablePaypals(): Promise<AssignablePaypal[]> {
  return prisma.paypalAccount.findMany({
    where: { status: "ACTIVE", vvroAccountId: null },
    orderBy: { email: "asc" },
    select: { id: true, email: true },
  });
}
