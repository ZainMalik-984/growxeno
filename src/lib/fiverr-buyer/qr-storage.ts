/**
 * PayPal authentication QR code images — stored in Supabase Storage bucket
 * "paypal-qr-codes" (public). Same pattern as fiverr-accounts/thumbnail.ts.
 *
 * Bucket setup: create a PUBLIC bucket named "paypal-qr-codes" in Supabase
 * Storage. No additional RLS policy required; upload goes through the server
 * with the secret key.
 */

export const PAYPAL_QR_BUCKET = "paypal-qr-codes";
export const PAYPAL_QR_MAX_BYTES = 4 * 1024 * 1024;
export const PAYPAL_QR_ACCEPT = "image/png,image/jpeg,image/webp";

export function paypalQrUrl(path: string, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (!supabaseUrl) return null;
  const base = supabaseUrl.replace(/\/+$/, "");
  const safePath = path.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${PAYPAL_QR_BUCKET}/${safePath}`;
}

export function pathFromPaypalQrUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${PAYPAL_QR_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return url.slice(idx + marker.length);
}
