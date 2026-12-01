"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { authorizeAction } from "@/lib/auth/authorize";
import {
  assignPaypalToVvro,
  blockPaypal,
  createPaypalAccount,
  createVvroAccount,
  generateLiveTotp,
  removePaypalQrCode,
  revealPaypalCredential,
  revealVvroPassword,
  setPaypalQrCode,
  setVvroActive,
  updatePaypalAccount,
  updateVvroAccount,
} from "./service";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const uuid = z.string().uuid("Invalid identifier.");

function ok(message: string): ActionResult {
  return { ok: true, message };
}
function err(error: string): ActionResult {
  return { ok: false, error };
}

// ---------------------------------------------------------------------------
// VVRO accounts
// ---------------------------------------------------------------------------

export async function createVvroAccountAction(input: {
  label: string;
  fiverrEmail: string;
  fiverrPassword?: string;
}): Promise<ActionResult & { id?: string }> {
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await createVvroAccount(actor, input);
  if (!result.ok) return err(result.error);
  revalidatePath("/fiverr-accounts/vvro");
  return { ok: true, message: "VVRO account created.", id: result.data.id };
}

export async function updateVvroAccountAction(input: {
  id: string;
  label: string;
  fiverrEmail: string;
  fiverrPassword?: string;
}): Promise<ActionResult> {
  const { id, ...rest } = input;
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await updateVvroAccount(actor, id, rest);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/vvro/${id}`);
  revalidatePath("/fiverr-accounts/vvro");
  return ok("Changes saved.");
}

export async function revealVvroPasswordAction(input: {
  id: string;
}): Promise<{ ok: true; password: string } | { ok: false; error: string }> {
  uuid.parse(input.id);
  const actor = await authorizeAction("vvro_accounts.credentials.view");
  const result = await revealVvroPassword(actor, input.id);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, password: result.data.password };
}

export async function setVvroActiveAction(input: {
  id: string;
  isActive: boolean;
}): Promise<ActionResult> {
  uuid.parse(input.id);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await setVvroActive(actor, input.id, input.isActive);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/vvro/${input.id}`);
  revalidatePath("/fiverr-accounts/vvro");
  return ok(input.isActive ? "Account reactivated." : "Account deactivated.");
}

// ---------------------------------------------------------------------------
// PayPal accounts
// ---------------------------------------------------------------------------

export async function createPaypalAccountAction(input: {
  email: string;
  authMailEmail?: string;
  password?: string;
  authMailPassword?: string;
  totpSecret?: string;
}): Promise<ActionResult & { id?: string }> {
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await createPaypalAccount(actor, input);
  if (!result.ok) return err(result.error);
  revalidatePath("/fiverr-accounts/paypal");
  return { ok: true, message: "PayPal account created.", id: result.data.id };
}

export async function updatePaypalAccountAction(input: {
  id: string;
  email: string;
  authMailEmail?: string;
  password?: string;
  authMailPassword?: string;
  totpSecret?: string;
}): Promise<ActionResult> {
  const { id, ...rest } = input;
  uuid.parse(id);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await updatePaypalAccount(actor, id, rest);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/paypal/${id}`);
  revalidatePath("/fiverr-accounts/paypal");
  return ok("Changes saved.");
}

export async function revealPaypalCredentialAction(input: {
  id: string;
  field: "password" | "authMailPassword" | "totpSecret";
}): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  uuid.parse(input.id);
  const actor = await authorizeAction("vvro_accounts.credentials.view");
  const result = await revealPaypalCredential(actor, input.id, input.field);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, value: result.data.value };
}

export async function generateLiveTotpAction(input: {
  id: string;
}): Promise<{ ok: true; code: string; secondsRemaining: number } | { ok: false; error: string }> {
  uuid.parse(input.id);
  const actor = await authorizeAction("vvro_accounts.credentials.view");
  const result = await generateLiveTotp(actor, input.id);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, code: result.data.code, secondsRemaining: result.data.secondsRemaining };
}

export async function assignPaypalToVvroAction(input: {
  vvroId: string;
  paypalId: string;
}): Promise<ActionResult> {
  uuid.parse(input.vvroId);
  uuid.parse(input.paypalId);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await assignPaypalToVvro(actor, input.vvroId, input.paypalId);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/vvro/${input.vvroId}`);
  revalidatePath("/fiverr-accounts/paypal");
  return ok("PayPal assigned.");
}

export async function blockPaypalAction(input: {
  vvroId: string;
  paypalId: string;
}): Promise<ActionResult> {
  uuid.parse(input.vvroId);
  uuid.parse(input.paypalId);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await blockPaypal(actor, input.vvroId, input.paypalId);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/vvro/${input.vvroId}`);
  revalidatePath("/fiverr-accounts/paypal");
  return ok("PayPal blocked.");
}

export async function setPaypalQrCodeAction(input: {
  paypalId: string;
  file: File;
}): Promise<ActionResult> {
  uuid.parse(input.paypalId);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await setPaypalQrCode(actor, input.paypalId, input.file);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/paypal/${input.paypalId}`);
  return ok("QR code uploaded.");
}

export async function removePaypalQrCodeAction(input: {
  paypalId: string;
}): Promise<ActionResult> {
  uuid.parse(input.paypalId);
  const actor = await authorizeAction("vvro_accounts.manage");
  const result = await removePaypalQrCode(actor, input.paypalId);
  if (!result.ok) return err(result.error);
  revalidatePath(`/fiverr-accounts/paypal/${input.paypalId}`);
  return ok("QR code removed.");
}
