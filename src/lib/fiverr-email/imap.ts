import "server-only";

// ImapFlow is a modern IMAP client. It is imported dynamically so that the
// module can be tree-shaken in environments that don't use it, and to avoid
// build-time issues if the package hasn't been installed yet.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ImapFlow } = require("imapflow");

export interface FetchedEmail {
  messageId: string;
  subject: string;
  date: Date;
  text: string;
  html: string;
}

/**
 * Connect to Gmail via IMAP and fetch Fiverr notification emails in a date range.
 *
 * Uses App Password authentication — no OAuth required. The App Password must
 * be generated at myaccount.google.com/apppasswords with 2-Step Verification
 * enabled on the Gmail account.
 */
export async function fetchFiverrEmailsFromGmail(
  email: string,
  appPassword: string,
  since: Date,
  before?: Date,
): Promise<FetchedEmail[]> {
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: email, pass: appPassword },
    logger: false,
  });

  await client.connect();

  const results: FetchedEmail[] = [];

  try {
    await client.mailboxOpen("[Gmail]/All Mail");

    // Build search criteria: FROM fiverr.com, received in the given date window.
    // ImapFlow's search uses RFC 3501 criteria.
    const searchCriteria: Record<string, unknown> = {
      from: "fiverr.com",
      since,
    };
    if (before) {
      searchCriteria.before = before;
    }

    const uids = await client.search(searchCriteria, { uid: true });
    if (!uids || uids.length === 0) return [];

    for await (const msg of client.fetch(uids, { envelope: true, bodyStructure: true, source: true }, { uid: true })) {
      try {
        const raw: Buffer = msg.source;
        const rawStr = raw.toString("utf8");

        const { text, html } = extractParts(rawStr);

        const messageId: string =
          (msg.envelope?.messageId as string | undefined)?.replace(/[<>]/g, "") ??
          `uid-${msg.uid}`;

        const subject: string = (msg.envelope?.subject as string | undefined) ?? "";
        const dateVal = msg.envelope?.date;
        const date: Date = dateVal instanceof Date ? dateVal : new Date(dateVal as string);

        results.push({ messageId, subject, date, text, html });
      } catch {
        // Skip malformed messages silently — the cron logs them separately.
      }
    }
  } finally {
    await client.logout();
  }

  return results;
}

/**
 * Minimal RFC 2822 / MIME part extractor.
 * Recursively walks nested multipart structures (mixed → alternative → text/html).
 */
function extractParts(raw: string): { text: string; html: string } {
  const result = { text: "", html: "" };
  walkPart(raw, result);
  return result;
}

function decodeBody(body: string, ce: string): string {
  if (ce === "quoted-printable") {
    return body
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
  if (ce === "base64") {
    try {
      return Buffer.from(body.replace(/\s/g, ""), "base64").toString("utf8");
    } catch {
      return "";
    }
  }
  return body;
}

function walkPart(part: string, result: { text: string; html: string }, depth = 0): void {
  if (depth > 20) return;
  // Use ^ with m flag to avoid matching Content-Type inside DKIM-Signature or similar
  const ctMatch = part.match(/^Content-Type:\s*([^\r\n;]+)/im);
  const ceMatch = part.match(/^Content-Transfer-Encoding:\s*([^\r\n]+)/im);
  const ct = ctMatch?.[1]?.trim().toLowerCase() ?? "";
  const ce = ceMatch?.[1]?.trim().toLowerCase() ?? "";

  // boundary= may be inline on the Content-Type line or on a folded continuation line
  const boundaryMatch = part.match(/boundary="?([^"\r\n;]+)"?/i);

  if (ct.startsWith("multipart/") && boundaryMatch) {
    // Split only the body (after the blank line) to avoid re-processing headers with the same boundary
    const boundary = boundaryMatch[1];
    const blankLine = part.indexOf("\r\n\r\n");
    const bodyStart = blankLine >= 0 ? blankLine + 4 : (part.indexOf("\n\n") >= 0 ? part.indexOf("\n\n") + 2 : 0);
    const body = bodyStart > 0 ? part.slice(bodyStart) : part;
    const subParts = body.split(new RegExp(`--${escapeRegex(boundary)}(?:--)?[\r\n]*`));
    for (const sub of subParts) {
      if (!sub.trim() || sub.trim() === "--") continue;
      walkPart(sub, result, depth + 1);
    }
    return;
  }

  // Leaf part — extract body after the first blank line
  const blankLine = part.indexOf("\r\n\r\n");
  const bodyStart = blankLine >= 0 ? blankLine + 4 : part.indexOf("\n\n") + 2;
  const rawBody = bodyStart > 1 ? part.slice(bodyStart) : "";
  const body = decodeBody(rawBody, ce);

  if (ct.includes("text/plain") && !result.text) result.text = body;
  else if (ct.includes("text/html") && !result.html) result.html = body;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
