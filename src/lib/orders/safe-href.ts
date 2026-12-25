const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

/**
 * The URL if it is a plain http(s) link, else null. A stored link is rendered as
 * a clickable `href`, so `javascript:`, `data:` and the like would be stored XSS.
 * Pure: the server never fetches a user-supplied URL.
 */
export function safeExternalHref(raw: string): string | null {
  try {
    return ALLOWED_SCHEMES.has(new URL(raw.trim()).protocol.toLowerCase()) ? raw.trim() : null;
  } catch {
    return null;
  }
}
