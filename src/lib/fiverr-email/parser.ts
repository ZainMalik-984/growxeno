/**
 * Fiverr order notification email parser.
 *
 * Fiverr sends a consistent HTML email when a new order is placed:
 *   Subject: "New Order: <gig title> from <buyer>"  (or similar variants)
 *   Body:    HTML table with order details including order ID, amount, delivery
 *
 * This module extracts the structured data from that email so the webhook
 * handler can create an Order record without touching the Fiverr platform.
 */

export interface ParsedFiverrOrder {
  orderId: string;
  gigTitle: string;
  buyerName: string;
  amount: number;
  currency: string;
  deliveryDays: number;
  orderDate: Date;
  /** Due date extracted from "Order #... is due <strong>DATE</strong>" in the email body. */
  deadline: Date | null;
  /** Buyer-supplied requirements extracted from the email body, if present. */
  requirements: string | null;
}

// Fiverr order IDs follow the pattern FO followed by 9–12 hex characters (e.g. FO61C3B42DD82).
const ORDER_ID_RE = /\b(FO[0-9A-Fa-f]{9,12})\b/;

// Subject patterns Fiverr uses for new order notifications.
// "You have a new order! Order #FO..." or "New order: Gig Title"
// "Great news: You've received an order from <buyer>"
// "Great news: You've received a milestones order from <buyer>"
const NEW_ORDER_SUBJECT_RE = /new order|received an? (?:\w+ )*order/i;

// Amount: "$25.00" or "USD 25.00" in the email body
const AMOUNT_RE = /\$\s*([\d,]+(?:\.\d{1,2})?)/;

// Delivery: "3 days", "1 day"
const DELIVERY_RE = /(\d+)\s+day/i;

function extractOrderId(text: string): string | null {
  return text.match(ORDER_ID_RE)?.[1]?.toUpperCase() ?? null;
}

function extractAmount(html: string, text: string): number {
  const match = html.match(AMOUNT_RE) ?? text.match(AMOUNT_RE);
  if (!match) return 0;
  return parseFloat(match[1].replace(/,/g, ""));
}

function extractDeliveryDays(html: string, text: string): number {
  const match = html.match(DELIVERY_RE) ?? text.match(DELIVERY_RE);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Extract buyer name from known Fiverr subject line formats:
 *   "New order from John: Gig Title"
 *   "New Order: Gig Title from John"
 *   "You have a new order from John!"
 *   "Great news: You've received a milestones order from John"
 */
function extractBuyerAndGig(
  subject: string,
  html: string,
): { buyerName: string; gigTitle: string } {
  // "New order from <buyer>: <gig>"
  let m = subject.match(/new order from ([^:]+):\s*(.+)/i);
  if (m) return { buyerName: m[1].trim(), gigTitle: m[2].trim() };

  // "New Order: <gig> from <buyer>"
  m = subject.match(/new order:\s*(.+?) from (.+)/i);
  if (m) return { buyerName: m[2].trim(), gigTitle: m[1].trim() };

  // "received a[n] [<type>] order from <buyer>" — covers standard and milestones
  m = subject.match(/received an? (?:\w+ )*order from ([^!.]+)/i);
  if (m) return { buyerName: m[1].trim(), gigTitle: "" };

  // "You have a new order from <buyer>"
  m = subject.match(/new order from ([^!.]+)/i);
  if (m) return { buyerName: m[1].trim(), gigTitle: "" };

  // Fall back: try to find a buyer name in the HTML ("Hi <name>" or "from <name>")
  const htmlBuyer = html.match(/from\s+<strong>([^<]+)<\/strong>/i)?.[1]
    ?? html.match(/buyer[:\s]+([^<\n,]+)/i)?.[1]
    ?? "Unknown";

  return { buyerName: htmlBuyer.trim(), gigTitle: subject.replace(/new order/i, "").trim() };
}

// "Order #FOXXX is due <strong>Dec 21, 2026</strong>"
const DUE_DATE_RE = /is due\s*(?:<[^>]+>)?\s*([A-Za-z]+ \d{1,2},\s*\d{4})/i;

function extractDeadline(html: string, text: string): Date | null {
  const raw = (html.match(DUE_DATE_RE) ?? text.match(DUE_DATE_RE))?.[1];
  if (!raw) return null;
  const d = new Date(raw.trim());
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Strip all HTML tags from a string and collapse whitespace.
 */
function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
}

/**
 * Extract the buyer-supplied order requirements from the email body.
 * Fiverr includes these in a section labelled "Requirements" or similar.
 */
function extractRequirements(html: string, text: string): string | null {
  // Pattern 1 (Fiverr standard): "buyer has provided the following order requirements:" paragraph
  // followed by an <ol> or <ul> list. Handles gig_order_with_requirements_started_to_seller template.
  const buyerReqMatch = html.match(
    /buyer has provided[^<]*requirements[^<]*<\/p>\s*(<(?:ol|ul)[^>]*>[\s\S]{5,3000}?<\/(?:ol|ul)>)/i,
  );
  if (buyerReqMatch) {
    const v = stripHtml(buyerReqMatch[1]);
    if (v.length >= 5) return v;
  }

  // Pattern 2: "requirements?" header in a table row or heading, followed by content
  const m = html.match(/requirements?\s*<\/[^>]+>\s*(?:<[^>]+>\s*)*([^<]{15,})/i);
  if (m) {
    const v = m[1].trim();
    if (v) return v;
  }

  // Pattern 3: "requirements?" label followed by a closing tag, capture until next section boundary
  const reqSection = html.match(
    /(?:order )?requirements?:?[^<]*<\/[^>]+>([\s\S]{15,1000}?)(?:<(?:h[1-6]|table|hr)|$)/i,
  );
  if (reqSection) {
    const v = stripHtml(reqSection[1]);
    if (v.length >= 10) return v;
  }

  // Plain text fallback
  const pt = text.match(/(?:order )?requirements?:?\s*\r?\n([\s\S]{10,500}?)(?:\r?\n\r?\n|$)/i);
  if (pt) {
    const v = pt[1].trim();
    if (v.length >= 10) return v;
  }

  return null;
}

/**
 * Parse a raw Fiverr order notification email.
 * Returns null if the email is not a new-order notification (e.g. promo, tip, review request).
 */
export function parseFiverrOrderEmail(
  subject: string,
  html: string,
  text: string,
  date: Date,
): ParsedFiverrOrder | null {
  if (!NEW_ORDER_SUBJECT_RE.test(subject)) return null;

  const orderId = extractOrderId(subject) ?? extractOrderId(html) ?? extractOrderId(text);
  if (!orderId) return null;

  const { buyerName, gigTitle } = extractBuyerAndGig(subject, html);
  const amount = extractAmount(html, text);
  const deadline = extractDeadline(html, text);
  const requirements = extractRequirements(html, text);

  // Prefer explicit delivery-days text; fall back to calculating from the due date.
  let deliveryDays = extractDeliveryDays(html, text);
  if (deliveryDays === 0 && deadline) {
    deliveryDays = Math.round((deadline.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  }

  return {
    orderId,
    gigTitle,
    buyerName,
    amount,
    currency: "USD",
    deliveryDays,
    orderDate: date,
    deadline,
    requirements,
  };
}
