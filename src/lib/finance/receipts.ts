import "server-only";

import { randomUUID } from "node:crypto";

import { sniffImage } from "@/lib/categories/images";
import { optimizeUpdateImage } from "@/lib/order-updates/optimize";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_RECEIPT_BYTES, MAX_RECEIPT_TOTAL_BYTES, MAX_RECEIPTS } from "./receipt-rules";

/** Receipt screenshots, kept in a private bucket and only served by this app (see the API route). */
export const RECEIPT_BUCKET = "payment-receipts";

/** Checks, compresses and uploads every file, or nothing at all. */
export async function storeReceipts(
  folder: string,
  files: readonly File[],
): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  if (files.length === 0) return { ok: true, paths: [] };
  if (files.length > MAX_RECEIPTS) return { ok: false, error: `Attach up to ${MAX_RECEIPTS} receipt images.` };
  if (files.some((file) => file.size > MAX_RECEIPT_BYTES) || files.reduce((sum, file) => sum + file.size, 0) > MAX_RECEIPT_TOTAL_BYTES) {
    return { ok: false, error: "Those images are too large. Try fewer or smaller ones." };
  }

  const images: Buffer[] = [];
  for (const file of files) {
    const original = new Uint8Array(await file.arrayBuffer());
    if (!sniffImage(original)) return { ok: false, error: "Receipts must be PNG, JPEG or WebP images." };
    const optimized = await optimizeUpdateImage(original);
    if (!optimized.ok) return { ok: false, error: "A receipt image couldn't be read. Try saving it again as a PNG or JPEG." };
    images.push(optimized.bytes);
  }

  let storage;
  try {
    storage = createSupabaseAdminClient().storage;
  } catch {
    return { ok: false, error: "Supabase administrative access is not configured." };
  }

  const paths: string[] = [];
  for (const bytes of images) {
    const path = `${folder}/${randomUUID()}.webp`;
    let result = await storage.from(RECEIPT_BUCKET).upload(path, bytes, { contentType: "image/webp", upsert: false });
    if (result.error && /bucket not found/i.test(result.error.message)) {
      // First receipt ever: make the private bucket, then try again.
      await storage.createBucket(RECEIPT_BUCKET, { public: false, fileSizeLimit: "4MB", allowedMimeTypes: ["image/webp"] });
      result = await storage.from(RECEIPT_BUCKET).upload(path, bytes, { contentType: "image/webp", upsert: false });
    }
    if (result.error) {
      await removeReceipts(paths);
      return { ok: false, error: `Upload failed: ${result.error.message}` };
    }
    paths.push(path);
  }
  return { ok: true, paths };
}

/** Best effort: a file left behind is harmless, a failed payment save must not be. */
export async function removeReceipts(paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await createSupabaseAdminClient().storage.from(RECEIPT_BUCKET).remove([...paths]);
  } catch {
    // Nothing to do: the payment no longer points at it.
  }
}

export async function downloadReceipt(path: string): Promise<Blob | null> {
  try {
    const { data, error } = await createSupabaseAdminClient().storage.from(RECEIPT_BUCKET).download(path);
    return error ? null : data;
  } catch {
    return null;
  }
}
