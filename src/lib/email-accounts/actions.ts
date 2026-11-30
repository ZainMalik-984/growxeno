"use server";

import { requirePermission } from "@/lib/auth/authorize";
import {
  clearCredential,
  createEmailAccount,
  deleteEmailAccount,
  linkFiverrAccount,
  revealCredential,
  setCredential,
  updateEmailAccount,
} from "./service";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };
export type RevealResult = { ok: true; value: string } | { ok: false; error: string };
export type CreateResult = { ok: true; message: string; accountId: string } | { ok: false; error: string };

// ── CRUD ────────────────────────────────────────────────────────────────────

export async function createEmailAccountAction(input: {
  email: string;
  phone?: string;
  notes?: string;
  recoveryEmailId?: string;
}): Promise<CreateResult> {
  const actor = await requirePermission("email_accounts.manage");
  const result = await createEmailAccount(actor, input);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: "Email account created", accountId: result.data.id };
}

export async function updateEmailAccountAction(input: {
  accountId: string;
  email?: string;
  phone?: string | null;
  notes?: string | null;
  recoveryEmailId?: string | null;
}): Promise<ActionResult> {
  const actor = await requirePermission("email_accounts.manage");
  const { accountId, ...data } = input;
  const result = await updateEmailAccount(actor, accountId, data);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.message };
}

export async function deleteEmailAccountAction(input: { accountId: string }): Promise<ActionResult> {
  const actor = await requirePermission("email_accounts.manage");
  const result = await deleteEmailAccount(actor, input.accountId);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.message };
}

// ── Credentials ─────────────────────────────────────────────────────────────

type CredentialField = "passwordEncrypted" | "totpSecretEncrypted" | "backupCodesEncrypted";

export async function setCredentialAction(input: {
  accountId: string;
  field: CredentialField;
  value: string;
}): Promise<ActionResult> {
  const actor = await requirePermission("email_accounts.manage");
  const result = await setCredential(actor, input.accountId, input.field, input.value);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.message };
}

export async function revealCredentialAction(input: {
  accountId: string;
  field: CredentialField;
}): Promise<RevealResult> {
  const actor = await requirePermission("email_accounts.view");
  const result = await revealCredential(actor, input.accountId, input.field);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, value: result.data.value };
}

export async function clearCredentialAction(input: {
  accountId: string;
  field: CredentialField;
}): Promise<ActionResult> {
  const actor = await requirePermission("email_accounts.manage");
  const result = await clearCredential(actor, input.accountId, input.field);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.message };
}

// ── Fiverr linking ───────────────────────────────────────────────────────────

export async function linkFiverrAccountAction(input: {
  fiverrAccountId: string;
  emailAccountId: string | null;
}): Promise<ActionResult> {
  const actor = await requirePermission("email_accounts.manage");
  const result = await linkFiverrAccount(actor, input.fiverrAccountId, input.emailAccountId);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: result.data.message };
}
