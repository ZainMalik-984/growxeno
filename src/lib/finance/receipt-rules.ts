/** Receipt screenshots on worker payments (2026-12-28). Pure: used by the server and the dialog. */

export const MAX_RECEIPTS = 4;
/** Largest single image the server accepts (the browser shrinks screenshots before sending). */
export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
/** All new images together, to stay under the Server Action body limit (9 MB, next.config.ts). */
export const MAX_RECEIPT_TOTAL_BYTES = 8.5 * 1024 * 1024;
export const RECEIPT_ACCEPT = "image/png,image/jpeg,image/webp";

/** The file's own name, which is what the URL carries (a stored path never leaves the server). */
export const receiptId = (path: string): string => path.slice(path.lastIndexOf("/") + 1).replace(/\.webp$/, "");

export const receiptUrl = (paymentId: string, id: string): string => `/api/payment-receipts/${paymentId}/${id}`;
