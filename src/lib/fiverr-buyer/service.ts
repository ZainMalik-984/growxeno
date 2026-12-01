import "server-only";

import { randomUUID } from "node:crypto";

import { recordAudit } from "@/lib/audit/record";
import type { Actor } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";
import { prisma } from "@/lib/db/prisma";
import { runTransaction, ServiceRejection, serviceFailure as failure, type ServiceResult } from "@/lib/db/transaction";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sniffImage } from "@/lib/categories/images";
import { generateTotpCode } from "./totp";
import { PAYPAL_QR_BUCKET, PAYPAL_QR_MAX_BYTES, pathFromPaypalQrUrl, paypalQrUrl } from "./qr-storage";

export type { ServiceResult };

// ---------------------------------------------------------------------------
// VVRO accounts
// ---------------------------------------------------------------------------

export type VvroAccountInput = {
  label: string;
  fiverrEmail: string;
  /** Undefined = leave unchanged; "" = clear; otherwise new password to encrypt. */
  fiverrPassword?: string;
};

export async function createVvroAccount(actor: Actor, input: VvroAccountInput): Promise<ServiceResult<{ id: string }>> {
  const label = input.label.trim();
  const fiverrEmail = input.fiverrEmail.trim();
  if (!label) return failure("Give the account a label.");
  if (!fiverrEmail) return failure("Enter the Fiverr email.");

  let fiverrPasswordEncrypted: string | null = null;
  if (input.fiverrPassword) {
    try {
      fiverrPasswordEncrypted = encryptSecret(input.fiverrPassword);
    } catch (err) {
      return failure((err as Error).message);
    }
  }

  return runTransaction(async (tx) => {
    const account = await tx.vvroAccount.create({
      data: { label, fiverrEmail, fiverrPasswordEncrypted },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "vvro_account.created",
      entityType: "VvroAccount",
      entityId: account.id,
      summary: `Added VVRO account ${label}`,
      newValue: { label, fiverrEmail },
    });
    return { id: account.id };
  });
}

export async function updateVvroAccount(actor: Actor, id: string, input: VvroAccountInput): Promise<ServiceResult> {
  const label = input.label.trim();
  const fiverrEmail = input.fiverrEmail.trim();
  if (!label) return failure("Give the account a label.");
  if (!fiverrEmail) return failure("Enter the Fiverr email.");

  let passwordUpdate: { fiverrPasswordEncrypted?: string | null } = {};
  if (input.fiverrPassword !== undefined) {
    if (input.fiverrPassword === "") {
      passwordUpdate = { fiverrPasswordEncrypted: null };
    } else {
      try {
        passwordUpdate = { fiverrPasswordEncrypted: encryptSecret(input.fiverrPassword) };
      } catch (err) {
        return failure((err as Error).message);
      }
    }
  }

  return runTransaction(async (tx) => {
    const existing = await tx.vvroAccount.findUnique({ where: { id }, select: { label: true } });
    if (!existing) throw new ServiceRejection("That VVRO account no longer exists.");
    await tx.vvroAccount.update({ where: { id }, data: { label, fiverrEmail, ...passwordUpdate } });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "vvro_account.updated",
      entityType: "VvroAccount",
      entityId: id,
      summary: `Updated VVRO account ${label}`,
      previousValue: { label: existing.label },
      newValue: { label, fiverrEmail },
    });
  });
}

export async function revealVvroPassword(actor: Actor, id: string): Promise<ServiceResult<{ password: string }>> {
  const account = await prisma.vvroAccount.findUnique({
    where: { id },
    select: { label: true, fiverrPasswordEncrypted: true },
  });
  if (!account) return failure("That VVRO account no longer exists.");
  if (!account.fiverrPasswordEncrypted) return failure("No Fiverr password is saved for this account.");
  let password: string;
  try {
    password = decryptSecret(account.fiverrPasswordEncrypted);
  } catch {
    return failure("Could not decrypt the saved password.");
  }
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "vvro_account.fiverr_password_revealed",
    entityType: "VvroAccount",
    entityId: id,
    summary: `${actor.user.fullName} revealed the Fiverr password for VVRO ${account.label}`,
  });
  return { ok: true, data: { password } };
}

export async function setVvroActive(actor: Actor, id: string, isActive: boolean): Promise<ServiceResult> {
  return runTransaction(async (tx) => {
    const account = await tx.vvroAccount.findUnique({ where: { id }, select: { label: true, isActive: true } });
    if (!account) throw new ServiceRejection("That VVRO account no longer exists.");
    if (account.isActive === isActive) throw new ServiceRejection(`${account.label} is already ${isActive ? "active" : "inactive"}.`);
    await tx.vvroAccount.update({ where: { id }, data: { isActive } });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: isActive ? "vvro_account.reactivated" : "vvro_account.deactivated",
      entityType: "VvroAccount",
      entityId: id,
      summary: `${isActive ? "Reactivated" : "Deactivated"} VVRO account ${account.label}`,
    });
  });
}

// ---------------------------------------------------------------------------
// PayPal accounts
// ---------------------------------------------------------------------------

export type PaypalAccountInput = {
  email: string;
  authMailEmail?: string;
  /** Undefined = leave unchanged; "" = clear; otherwise new value to encrypt. */
  password?: string;
  authMailPassword?: string;
  totpSecret?: string;
};

function encryptOptional(value: string | undefined, label: string): { ok: true; encrypted: string | null } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, encrypted: undefined as unknown as null };
  if (value === "") return { ok: true, encrypted: null };
  try {
    return { ok: true, encrypted: encryptSecret(value) };
  } catch (err) {
    return { ok: false, error: `${label}: ${(err as Error).message}` };
  }
}

export async function createPaypalAccount(actor: Actor, input: PaypalAccountInput): Promise<ServiceResult<{ id: string }>> {
  const email = input.email.trim();
  if (!email) return failure("Enter the PayPal email.");

  const pw = encryptOptional(input.password, "Password");
  if (!pw.ok) return failure(pw.error);
  const am = encryptOptional(input.authMailPassword, "Auth mail password");
  if (!am.ok) return failure(am.error);
  const totp = encryptOptional(input.totpSecret, "TOTP secret");
  if (!totp.ok) return failure(totp.error);

  return runTransaction(async (tx) => {
    const account = await tx.paypalAccount.create({
      data: {
        email,
        authMailEmail: input.authMailEmail?.trim() || null,
        passwordEncrypted: pw.encrypted,
        authMailPasswordEncrypted: am.encrypted,
        totpSecretEncrypted: totp.encrypted,
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "paypal_account.created",
      entityType: "PaypalAccount",
      entityId: account.id,
      summary: `Added PayPal account ${email}`,
      newValue: { email, authMailEmail: input.authMailEmail || null },
    });
    return { id: account.id };
  });
}

export async function updatePaypalAccount(actor: Actor, id: string, input: PaypalAccountInput): Promise<ServiceResult> {
  const email = input.email.trim();
  if (!email) return failure("Enter the PayPal email.");

  const pw = encryptOptional(input.password, "Password");
  if (!pw.ok) return failure(pw.error);
  const am = encryptOptional(input.authMailPassword, "Auth mail password");
  if (!am.ok) return failure(am.error);
  const totp = encryptOptional(input.totpSecret, "TOTP secret");
  if (!totp.ok) return failure(totp.error);

  return runTransaction(async (tx) => {
    const existing = await tx.paypalAccount.findUnique({ where: { id }, select: { email: true } });
    if (!existing) throw new ServiceRejection("That PayPal account no longer exists.");

    const data: Record<string, unknown> = {
      email,
      authMailEmail: input.authMailEmail?.trim() || null,
    };
    if (input.password !== undefined) data.passwordEncrypted = pw.encrypted;
    if (input.authMailPassword !== undefined) data.authMailPasswordEncrypted = am.encrypted;
    if (input.totpSecret !== undefined) data.totpSecretEncrypted = totp.encrypted;

    await tx.paypalAccount.update({ where: { id }, data });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "paypal_account.updated",
      entityType: "PaypalAccount",
      entityId: id,
      summary: `Updated PayPal account ${email}`,
      previousValue: { email: existing.email },
      newValue: { email, authMailEmail: input.authMailEmail || null },
    });
  });
}

type PaypalCredentialField = "password" | "authMailPassword" | "totpSecret";

const FIELD_MAP: Record<PaypalCredentialField, { dbField: "passwordEncrypted" | "authMailPasswordEncrypted" | "totpSecretEncrypted"; label: string; action: string }> = {
  password: { dbField: "passwordEncrypted", label: "PayPal password", action: "paypal_account.password_revealed" },
  authMailPassword: { dbField: "authMailPasswordEncrypted", label: "auth mail password", action: "paypal_account.auth_mail_password_revealed" },
  totpSecret: { dbField: "totpSecretEncrypted", label: "TOTP secret", action: "paypal_account.totp_secret_revealed" },
};

export async function revealPaypalCredential(
  actor: Actor,
  id: string,
  field: PaypalCredentialField,
): Promise<ServiceResult<{ value: string }>> {
  const { dbField, label, action } = FIELD_MAP[field];
  const account = await prisma.paypalAccount.findUnique({
    where: { id },
    select: { email: true, [dbField]: true },
  });
  if (!account) return failure("That PayPal account no longer exists.");
  const encrypted = (account as Record<string, unknown>)[dbField] as string | null;
  if (!encrypted) return failure(`No ${label} is saved for this account.`);
  let value: string;
  try {
    value = decryptSecret(encrypted);
  } catch {
    return failure(`Could not decrypt the ${label}.`);
  }
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action,
    entityType: "PaypalAccount",
    entityId: id,
    summary: `${actor.user.fullName} revealed the ${label} for PayPal ${account.email}`,
  });
  return { ok: true, data: { value } };
}

export async function generateLiveTotp(actor: Actor, id: string): Promise<ServiceResult<{ code: string; secondsRemaining: number }>> {
  const account = await prisma.paypalAccount.findUnique({
    where: { id },
    select: { email: true, totpSecretEncrypted: true },
  });
  if (!account) return failure("That PayPal account no longer exists.");
  if (!account.totpSecretEncrypted) return failure("No TOTP secret is saved for this account.");
  let secret: string;
  try {
    secret = decryptSecret(account.totpSecretEncrypted);
  } catch {
    return failure("Could not decrypt the TOTP secret.");
  }
  let result: { code: string; secondsRemaining: number };
  try {
    result = generateTotpCode(secret);
  } catch (err) {
    return failure(`Invalid TOTP secret: ${(err as Error).message}`);
  }
  await recordAudit(prisma, {
    actorUserId: actor.user.id,
    actorEmail: actor.user.email,
    action: "paypal_account.totp_code_generated",
    entityType: "PaypalAccount",
    entityId: id,
    summary: `${actor.user.fullName} generated a live TOTP code for PayPal ${account.email}`,
  });
  return { ok: true, data: result };
}

// ---------------------------------------------------------------------------
// PayPal ↔ VVRO assignment
// ---------------------------------------------------------------------------

export async function assignPaypalToVvro(actor: Actor, vvroId: string, paypalId: string): Promise<ServiceResult> {
  return runTransaction(async (tx) => {
    const vvro = await tx.vvroAccount.findUnique({ where: { id: vvroId }, select: { label: true } });
    if (!vvro) throw new ServiceRejection("That VVRO account no longer exists.");

    const paypal = await tx.paypalAccount.findUnique({ where: { id: paypalId }, select: { email: true, status: true, vvroAccountId: true } });
    if (!paypal) throw new ServiceRejection("That PayPal account no longer exists.");
    if (paypal.status !== "ACTIVE") throw new ServiceRejection("Only an active PayPal can be assigned.");
    if (paypal.vvroAccountId !== null) throw new ServiceRejection("That PayPal is already assigned to another VVRO.");

    // Unassign any existing active PayPal from this VVRO first (belt-and-braces)
    const existing = await tx.paypalAccount.findFirst({
      where: { vvroAccountId: vvroId, status: "ACTIVE" },
      select: { id: true, email: true },
    });
    if (existing) {
      await tx.paypalAccount.update({ where: { id: existing.id }, data: { vvroAccountId: null } });
      await tx.vvroPaypalEvent.create({
        data: { vvroAccountId: vvroId, paypalAccountId: existing.id, action: "unassigned", actorLabel: actor.user.fullName ?? actor.user.email },
      });
    }

    await tx.paypalAccount.update({ where: { id: paypalId }, data: { vvroAccountId: vvroId } });
    await tx.vvroPaypalEvent.create({
      data: { vvroAccountId: vvroId, paypalAccountId: paypalId, action: "assigned", actorLabel: actor.user.fullName ?? actor.user.email },
    });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "vvro.paypal_assigned",
      entityType: "VvroAccount",
      entityId: vvroId,
      summary: `Assigned PayPal ${paypal.email} to VVRO ${vvro.label}`,
      newValue: { paypalEmail: paypal.email },
    });
  });
}

export async function blockPaypal(actor: Actor, vvroId: string, paypalId: string): Promise<ServiceResult> {
  return runTransaction(async (tx) => {
    const vvro = await tx.vvroAccount.findUnique({ where: { id: vvroId }, select: { label: true } });
    if (!vvro) throw new ServiceRejection("That VVRO account no longer exists.");

    const paypal = await tx.paypalAccount.findUnique({ where: { id: paypalId }, select: { email: true, status: true, vvroAccountId: true } });
    if (!paypal) throw new ServiceRejection("That PayPal account no longer exists.");
    if (paypal.status === "BLOCKED") throw new ServiceRejection("That PayPal is already blocked.");

    await tx.paypalAccount.update({ where: { id: paypalId }, data: { status: "BLOCKED", vvroAccountId: null } });
    await tx.vvroPaypalEvent.create({
      data: { vvroAccountId: vvroId, paypalAccountId: paypalId, action: "blocked", actorLabel: actor.user.fullName ?? actor.user.email },
    });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "vvro.paypal_blocked",
      entityType: "VvroAccount",
      entityId: vvroId,
      summary: `Blocked PayPal ${paypal.email} on VVRO ${vvro.label}`,
      newValue: { paypalEmail: paypal.email },
    });
  });
}

// ---------------------------------------------------------------------------
// QR code image
// ---------------------------------------------------------------------------

const STORAGE_NOT_READY = 'Image storage isn\'t set up yet. In Supabase, create a public Storage bucket named "paypal-qr-codes".';

export async function setPaypalQrCode(actor: Actor, paypalId: string, file: File): Promise<ServiceResult<{ qrCodeUrl: string }>> {
  if (file.size === 0) return failure("Choose an image to upload.");
  if (file.size > PAYPAL_QR_MAX_BYTES) return failure("That image is larger than 4 MB. Choose a smaller one.");

  const original = new Uint8Array(await file.arrayBuffer());
  if (!sniffImage(original)) return failure("Use a PNG, JPEG or WebP image.");

  const paypal = await prisma.paypalAccount.findUnique({ where: { id: paypalId }, select: { email: true, qrCodeUrl: true } });
  if (!paypal) return failure("That PayPal account no longer exists.");

  let storage: ReturnType<ReturnType<typeof createSupabaseAdminClient>["storage"]["from"]>;
  try {
    storage = createSupabaseAdminClient().storage.from(PAYPAL_QR_BUCKET);
  } catch {
    return failure("Supabase administrative access is not configured.");
  }

  const path = `${paypalId}/${randomUUID()}.png`;
  const upload = await storage.upload(path, original, {
    contentType: file.type || "image/png",
    cacheControl: "31536000",
    upsert: false,
  });
  if (upload.error) {
    return failure(/bucket not found/i.test(upload.error.message) ? STORAGE_NOT_READY : `Upload failed: ${upload.error.message}`);
  }

  const url = paypalQrUrl(path);
  if (!url) return failure("Supabase URL is not configured.");

  const prevPath = paypal.qrCodeUrl ? pathFromPaypalQrUrl(paypal.qrCodeUrl) : null;

  const result = await runTransaction(async (tx) => {
    await tx.paypalAccount.update({ where: { id: paypalId }, data: { qrCodeUrl: url } });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "paypal_account.qr_code_updated",
      entityType: "PaypalAccount",
      entityId: paypalId,
      summary: `${prevPath ? "Replaced" : "Added"} QR code for PayPal ${paypal.email}`,
    });
    return { qrCodeUrl: url };
  });

  if (!result.ok) {
    await storage.remove([path]).catch(() => {});
    return result;
  }
  if (prevPath) await storage.remove([prevPath]).catch(() => {});
  return result;
}

export async function removePaypalQrCode(actor: Actor, paypalId: string): Promise<ServiceResult> {
  const paypal = await prisma.paypalAccount.findUnique({ where: { id: paypalId }, select: { email: true, qrCodeUrl: true } });
  if (!paypal) return failure("That PayPal account no longer exists.");
  if (!paypal.qrCodeUrl) return { ok: true, data: undefined };

  const result = await runTransaction(async (tx) => {
    await tx.paypalAccount.update({ where: { id: paypalId }, data: { qrCodeUrl: null } });
    await recordAudit(tx, {
      actorUserId: actor.user.id,
      actorEmail: actor.user.email,
      action: "paypal_account.qr_code_removed",
      entityType: "PaypalAccount",
      entityId: paypalId,
      summary: `Removed QR code for PayPal ${paypal.email}`,
    });
  });

  if (result.ok && paypal.qrCodeUrl) {
    const path = pathFromPaypalQrUrl(paypal.qrCodeUrl);
    if (path) {
      try {
        await createSupabaseAdminClient().storage.from(PAYPAL_QR_BUCKET).remove([path]);
      } catch { /* leftover file is harmless */ }
    }
  }
  return result;
}
