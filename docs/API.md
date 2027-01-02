# Application interfaces

Every server interface that exists **today**. This document tracks implementation; when an interface
changes, this file changes with it — and a unit test (`tests/unit/api-doc.test.ts`) fails if a Server
Action exists that is not listed here.

The application exposes **no general-purpose REST or GraphQL API**. Data leaves the server in exactly
three ways: server-rendered pages, **Server Actions** (every mutation, plus a few reads for pickers),
and **five Route Handlers** (below). The Supabase-generated APIs (PostgREST, GraphQL, Storage,
Realtime) are closed to the browser key by RLS and are audited by `pnpm security:audit` — see
`docs/SECURITY.md`.

**Common behaviour for every Server Action**

1. Input is parsed with Zod. A parse failure returns `{ ok: false, error: "Invalid request." }` —
   deliberately terse, so the shape of the schema is not a probing tool.
2. Authorization uses `authorizeAction(key)` (or `authorizeAuthenticatedAction()` for an action that is
   self-scoped by construction), which resolves identity from the **verified Supabase session**. A
   submitted user id is never trusted.
3. The service runs the change, its guards and its audit row in **one transaction**.
4. Affected paths are revalidated.

| Result | Meaning |
| --- | --- |
| `{ ok: true, message }` | Applied. `message` is user-facing. |
| `{ ok: false, error }` | Refused. `error` is user-facing and non-revealing. |

---

## Route Handlers

| Route | Method | Who may call it | Returns |
| --- | --- | --- | --- |
| `/search?q=` | GET | any signed-in, active user; **each result category is filtered by the permission that governs viewing it** (`orders.view` with its assigned-only scope, `customers.view`, `employees.view.all`, `outsourced_workers.view`, `services.view`, `categories.view`) | JSON `{ results }`, at most 5 hits per category, `Cache-Control: private, no-store`. Term must be 2–80 characters |
| `/daily-stats/export` | GET | `daily_stats.export`, scoped like the list (own rows unless `daily_stats.view.all`) | CSV |
| `/api/cron/youtube-stats` | GET | the scheduler only: `Authorization: Bearer $CRON_SECRET` (compared in constant time; refused when `CRON_SECRET` is unset). Public to the proxy, so a cron job without a session reaches it | JSON `{ checked, failed, skipped? }` — refreshes YouTube stats on items older than the interval in Settings (2026-11-10) |
| `/api/item-updates/[updateId]/[index]` | GET | a signed-in user who can see the order item the update was posted on (`orders.view.all`, or the item's own worker) | the screenshot (WebP) from the private `item-updates` bucket, `Cache-Control: private`. 404 when it doesn't exist **or** the viewer may not see it, so it never confirms an image exists (2026-11-11) |
| `/api/payment-receipts/[paymentId]/[fileId]` | GET | a signed-in user with `finance.worker_payments.view`, or the outsourced worker the payment went to | the receipt screenshot (WebP) from the private `payment-receipts` bucket, `Cache-Control: private`. 404 when it doesn't exist or the viewer may not see it (2026-12-28) |
| `/auth/callback` | GET | anyone holding an emailed one-time link | redirect only — verifies the token, then redirects to a same-site path (`safeRedirectPath` rejects `//host`, `/\host`, control characters). Returns no data |

An anonymous request to any of them (except the cron route, which checks its own secret) is redirected
to `/login` by the proxy and refused again by the handler itself.

---

## Server Actions

138 actions across 19 files. "Requires" is the permission key checked before any data is touched.
A key ending `.all` widens *which records*, not *whether* — see `docs/PERMISSIONS.md` §3.

### Authentication — `src/lib/auth/actions.ts`

| Action | Requires |
| --- | --- |
| `signIn` | public by nature (login flow) |
| `signOut` | public by nature (login flow) |
| `requestPasswordResetAction` | public by nature (login flow) |
| `updatePasswordAction` | a valid session from the emailed link |

### Access control (users, roles, permissions) — `src/lib/access/actions.ts`

| Action | Requires |
| --- | --- |
| `assignRoleAction` | `users.edit` (only a role whose permissions the actor already holds, 2026-11-04) |
| `removeRoleAction` | `users.edit` |
| `setDirectPermissionAction` | `users.edit` — allowing needs the actor to hold that permission (2026-12-25) |
| `clearDirectPermissionAction` | `users.edit` — lifting a deny needs the actor to hold that permission |
| `setRolePermissionAction` | `roles.edit` — adding needs the actor to hold that permission |
| `setUserActiveAction` | `users.edit` |
| `updateEmployeeProfileAction` | `users.edit` — name, display name, job title, phone, WhatsApp, roles, active status and commission % in one save; not your own roles/status/commission; can only give a role whose permissions you hold; lockout-guarded. Email is read-only |
| `createRoleAction` | `roles.create` |
| `updateRoleAction` | `roles.edit` |
| `duplicateRoleAction` | `roles.create` |
| `deleteRoleAction` | `roles.delete` |
| `createUserAction` | `users.create` (only roles whose permissions the actor already holds, 2026-12-25) |
| `setUserPasswordAction` | `users.edit`, and only for a user whose permissions the actor already holds (2026-12-25) — sets a user's password directly through Supabase (the user needs an auth account). An invite-pending account is activated at the same time. Audited. Validation problems come back as `fieldErrors` |
| `resendEmployeeInviteAction` | `users.edit` — only while the invitation is still pending: replaces the auth account and sends a new invitation |

Buyer's actions (`createBuyerAction`, `updateBuyerAction`, `setBuyerActiveAction`,
`deleteBuyerAction`, `addBuyerContactAction`, `updateBuyerContactAction`,
`removeBuyerContactAction`, `setBuyerServicePriceAction`, `clearBuyerServicePriceAction`) were
removed entirely along with `src/lib/buyers/*`, post-Phase-10 (2026-09-28, owner-directed) — see
`docs/DATABASE.md`'s "Buyer — REMOVED entirely" note.

### Customers — `src/lib/customers/actions.ts`

| Action | Requires |
| --- | --- |
| `createCustomerAction` | `customers.create` |
| `updateCustomerAction` | `customers.edit` |
| `deleteCustomerAction` | `customers.delete` |
| `searchCustomersAction` | `customers.view` |

### Categories — `src/lib/categories/actions.ts`

| Action | Requires |
| --- | --- |
| `createCategoryAction` | `categories.create` |
| `updateCategoryAction` | `categories.edit` |
| `deleteCategoryAction` | `categories.delete` (also removes its image file) |
| `setCategoryImageAction` | `categories.edit` — FormData `categoryId` + `file`; PNG/JPEG/WebP by content, original ≤ 8 MB; compressed to WebP ≤ 800×800 (metadata stripped) and uploaded to Storage bucket `category-images` |
| `removeCategoryImageAction` | `categories.edit` |
| `setCategoryActiveAction` | `categories.edit` — deactivating switches off all its active services (marked `deactivatedByCategory`); reactivating brings back exactly those |

### Services — `src/lib/services/actions.ts`

| Action | Requires |
| --- | --- |
| `createServiceAction` | `services.create` |
| `updateServiceAction` | `services.edit` |
| `setServiceActiveAction` | `services.edit` |
| `deleteServiceAction` | `services.delete` |

### Orders and order items — `src/lib/orders/actions.ts`

| Action | Requires |
| --- | --- |
| `createOrderAction` | `orders.create` |
| `updateOrderAction` | `orders.edit` |
| `changeOrderStatusAction` | `orders.change_status` **and** `orders.view.all` (2026-11-03: workers hold `orders.change_status` only for their own items) |
| `addOrderItemAction` | `orders.create` |
| `updateOrderItemAction` | `orders.edit` (never changes the item deadline) |
| `setOrderItemDeadlineAction` | `orders.edit` — sets an item's worker deadline by hand, or `deadline: null` to follow the order again |
| `removeOrderItemAction` | `orders.edit` |
| `assignOrderItemWorkerAction` | `orders.assign` — when a worker is newly set, also emails them the task (Resend) per their "Send new tasks by" setting and returns `delivery` (email result + a prefilled `wa.me` link for the admin to send) |
| `getAssignmentMessageAction` | `orders.assign` — "Message worker": the prefilled WhatsApp link again; `resendEmail: true` sends the email once more (logged in `message_logs`) |
| `changeOrderItemStatusAction` | `orders.change_status`; marking done reads YouTube first, and a worker can mark a YouTube subscribers/views/likes/comments item done only once the count reaches the target |
| `acceptItemDeliveryAction` | `orders.change_status` + `orders.view.all` — accepts a done item's delivery, which puts its pay in the worker's balance; notifies the worker |
| `setItemWorkerPaidAction` | `finance.worker_payments.manage` — marks an item's worker pay as already paid, or not (2026-11-18). No payment record is created. Needs an assigned worker and, to mark paid, a pay amount. When the worker holds credit it first answers with a question (`method`: use the credit, or paid separately); undoing a task paid by a payment asks first (`release`) and returns the money to credit (2026-12-28). Logged in the order's activity and the audit log |
| `updateOrderItemProgressAction` | `orders.change_status` — narrowed further in the service to the assigned worker (their own item only) or `orders.view.all` |
| `cancelOrderItemWithAdjustedCostAction` | `orders.change_status` |
| `rejectTaskAction` | `orders.change_status`, then only the item's assigned worker, and only before accepting: unassigns the task (no worker, no cost), notifies the team with the optional reason (2026-11-12) |
| `reassignRemainderAction` | `orders.assign` and `orders.create` — a worker said they can't continue (open "WITHDRAW" request): in one transaction marks their item completed with its target cut to what was delivered (cancelled if nothing was), paid for that part, creates a new item with the same service, link, links and deadline starting where the old one stopped, assigns it to another active worker, closes the request and notifies everyone on the order; then emails / prepares WhatsApp for the new worker (2026-11-11) |
| `addOrderNoteAction` | `orders.comment` |
| `raiseOrderAlertAction` | `orders.comment` **and** `orders.view.all`, and never an outsourced worker's account — adds an order alert (`audience`: `INTERNAL` or `ALL`; `level`: `INFO`, `WARNING` or `DANGER`), or with `replacesAlertId` saves a new version of that one |
| `resolveOrderAlertAction` | as above — closes an open alert, with an optional note |
| `deleteOrderAction` | `orders.delete` — permanently deletes the order. Audited |

### Fiverr accounts and gigs — `src/lib/fiverr-accounts/actions.ts`

| Action | Requires |
| --- | --- |
| `createFiverrAccountAction` | `fiverr_accounts.manage` |
| `updateFiverrAccountAction` | `fiverr_accounts.manage` |
| `setFiverrAccountActiveAction` | `fiverr_accounts.manage` |
| `revealFiverrPaypalPasswordAction` | `fiverr_accounts.credentials.view` — narrower than, and separate from, `fiverr_accounts.view`; every call writes its own audit row |
| `createGigAction` | `fiverr_accounts.manage` |
| `updateGigAction` | `fiverr_accounts.manage` |
| `setGigActiveAction` | `fiverr_accounts.manage` |
| `createGigStatAction` | `fiverr_accounts.manage` |
| `updateGigStatAction` | `fiverr_accounts.manage` |
| `setGigThumbnailAction` | `fiverr_accounts.manage` — FormData `gigId` + `file`; PNG/JPEG/WebP by content, ≤ 8 MB, compressed to WebP and stored in Supabase Storage |
| `removeGigThumbnailAction` | `fiverr_accounts.manage` |
| `getGigStatsForRangeAction` | `fiverr_accounts.view` — read: one gig's daily stats between two dates |
| `bulkUpsertGigStatsAction` | `fiverr_accounts.view`, then `fiverr_accounts.manage` or `fiverr_accounts.stats.manage` — creates or updates up to 366 days of one gig's stats |
| `deleteGigStatsForRangeAction` | `fiverr_accounts.view`, then `fiverr_accounts.manage` |
| `setGmailAppPasswordAction` | `fiverr_accounts.manage` — stored encrypted |
| `revealGmailAppPasswordAction` | `fiverr_accounts.credentials.view`; audited |
| `clearGmailAppPasswordAction` | `fiverr_accounts.manage` |
| `setEmailMonitoringAction` | `fiverr_accounts.manage` — turns order-email monitoring on or off; turning it on needs a saved Gmail App Password |
| `testFetchEmailsAction` | `fiverr_accounts.manage` — reads the account's mailbox between two dates and returns the matching emails (text and HTML) with what was parsed from each. Creates nothing |
| `createOrderFromEmailAction` | `orders.create` — creates an order from a parsed Fiverr email; an order already imported is refused |

The PayPal password is stored AES-256-GCM-encrypted (`src/lib/crypto/secret-box.ts`, key from
`CREDENTIALS_ENCRYPTION_KEY`) and is never included in a list or detail query — only a derived
`hasPaypalPassword` boolean. Reading the plaintext back requires the separate reveal action above.

### VVRO and PayPal accounts — `src/lib/fiverr-buyer/actions.ts`

Passwords and TOTP secrets are stored encrypted and are only returned by the reveal actions.

| Action | Requires |
| --- | --- |
| `createVvroAccountAction` | `vvro_accounts.manage` |
| `updateVvroAccountAction` | `vvro_accounts.manage` |
| `setVvroActiveAction` | `vvro_accounts.manage` |
| `revealVvroPasswordAction` | `vvro_accounts.credentials.view`; audited |
| `createPaypalAccountAction` | `vvro_accounts.manage` |
| `updatePaypalAccountAction` | `vvro_accounts.manage` |
| `revealPaypalCredentialAction` | `vvro_accounts.credentials.view` — password, auth-mail password or TOTP secret; audited |
| `generateLiveTotpAction` | `vvro_accounts.credentials.view` — the current one-time code and its seconds left; audited |
| `assignPaypalToVvroAction` | `vvro_accounts.manage` — an active, unassigned PayPal only; the VVRO's previous one is unassigned |
| `blockPaypalAction` | `vvro_accounts.manage` — marks the PayPal blocked and unassigns it |
| `setPaypalQrCodeAction` | `vvro_accounts.manage` — PNG/JPEG/WebP, ≤ 4 MB |
| `removePaypalQrCodeAction` | `vvro_accounts.manage` |

### Email accounts — `src/lib/email-accounts/actions.ts`

These check with `requirePermission`, so a refusal redirects to `/forbidden` instead of returning
`{ ok: false }`, and input is not parsed with Zod first. Credentials are stored encrypted.

| Action | Requires |
| --- | --- |
| `createEmailAccountAction` | `email_accounts.manage` |
| `updateEmailAccountAction` | `email_accounts.manage` |
| `deleteEmailAccountAction` | `email_accounts.manage` |
| `setCredentialAction` | `email_accounts.manage` |
| `revealCredentialAction` | `email_accounts.view` — returns the decrypted credential; audited |
| `clearCredentialAction` | `email_accounts.manage` |
| `linkFiverrAccountAction` | `email_accounts.manage` — links a Fiverr account to an email account, or unlinks it |

### Outsourced workers — `src/lib/outsourced-workers/actions.ts`

| Action | Requires |
| --- | --- |
| `createOutsourcedWorkerAction` | `outsourced_workers.create` |
| `updateOutsourcedWorkerAction` | `outsourced_workers.edit` |
| `setOutsourcedWorkerActiveAction` | `outsourced_workers.edit` |
| `setServiceRateAction` | `outsourced_workers.edit` |
| `clearServiceRateAction` | `outsourced_workers.edit` |
| `inviteOutsourcedWorkerToLoginAction` | `outsourced_workers.edit` — emails the branded invitation through Resend; the profile stays inactive ("Invite pending") until they set a password (2026-11-12) |
| `resendOutsourcedWorkerInviteAction` | `outsourced_workers.edit` — a new invitation link for a worker who hasn't set a password yet (2026-11-12) |

### Daily statistics — `src/lib/daily-stats/actions.ts`

| Action | Requires |
| --- | --- |
| `createDailyStatAction` | `daily_stats.create` |
| `updateDailyStatAction` | `daily_stats.edit` |
| `deleteDailyStatAction` | `daily_stats.delete` |
| `bulkUpsertDailyStatsAction` | `daily_stats.create` |
| `copyPreviousDayAction` | `daily_stats.create` |

### Finance — `src/lib/finance/actions.ts`

| Action | Requires |
| --- | --- |
| `createExpenseCategoryAction` | `finance.expenses.create` |
| `setExpenseCategoryActiveAction` | `finance.expenses.edit` |
| `createExpenseAction` | `finance.expenses.create` |
| `updateExpenseAction` | `finance.expenses.edit` |
| `getPayContextAction` | `finance.worker_payments.manage` — a worker's unpaid tasks, unused credit and payment details, for the payment dialog |
| `createWorkerPaymentAction` | `finance.worker_payments.manage` — form data: `data` (JSON) and `receipts` files. For an outsourced worker it pays tasks as `mode` says; refused if the outcome differs from the dialog's preview |
| `applyWorkerCreditAction` | `finance.worker_payments.manage` — pays tasks from credit, with no new payment |
| `updateWorkerPaymentAction` | `finance.worker_payments.manage` — form data. The amount can't go below what is on tasks; worker and currency are locked while it covers any |
| `deleteWorkerPaymentAction` | `finance.worker_payments.manage` — its tasks become unpaid again |

`createBuyerPaymentAction`/`updateBuyerPaymentAction`/`deleteBuyerPaymentAction` were removed with
Buyer, post-Phase-10 (2026-09-28). `setOrderRefundedAction` (removed 2026-11-03: refunds are now the "Refunded / Cancelled" order status) had moved off `finance.buyer_payments.manage`
onto the new `finance.revenue.manage` (docs/PERMISSIONS.md) at the same time.

### Notifications, preferences and templates — `src/lib/notifications/actions.ts`

| Action | Requires |
| --- | --- |
| `markNotificationReadAction` | signed-in user only (self-scoped) |
| `markAllNotificationsReadAction` | signed-in user only (self-scoped) |
| `setNotificationPreferenceAction` | signed-in user only (self-scoped) |
| `createTemplateAction` | `templates.manage` |
| `updateTemplateAction` | `templates.manage` |
| `setTemplateActiveAction` | `templates.manage` |
| `deleteTemplateAction` | `templates.manage` |

### Application settings — `src/lib/settings/actions.ts`

| Action | Requires |
| --- | --- |
| `saveWorkerDeadlineSettingsAction` | `settings.edit` — saves the worker-deadline gap and rules, then recalculates the automatic deadlines of open orders' items |
| `saveFiverrFeeSettingsAction` | `settings.edit` — the % Fiverr keeps from each Fiverr order, used for employee commission |
| `saveYoutubeStatsSettingsAction` | `settings.edit` — turns the automatic YouTube stats refresh on/off and sets its interval (1–168 hours) |
| `saveSiteContactAction` | `settings.edit` — email, phone and WhatsApp shown on the public home page; regenerates `/` |

### YouTube stats — `src/lib/youtube/actions.ts`

Reads public stats from the YouTube Data API v3 (`YOUTUBE_API_KEY`). Only the channel/video id parsed
from the link is sent to Google; the link itself is never fetched by the server.

| Action | Requires |
| --- | --- |
| `lookupYoutubeLinkAction` | signed in, plus `orders.create` or `orders.edit` — previews a link while an item is filled in (title, channel/video id, counts, Studio link). Saves nothing |
| `refreshOrderItemStatsAction` | `orders.view`, narrowed in the service to items the actor can see (`orders.view.all`, or their own item). Saves a reading to the item's history; a second press within 30 s reuses the last reading |

### Website inquiries — `src/lib/inquiries/actions.ts`

| Action | Requires |
| --- | --- |
| `submitInquiryAction` | **public, no sign-in** — the home page contact form. Validated (`inquirySchema`), honeypot field, at most 3 per visitor per 10 minutes (keyed hash of the IP) |
| `setInquiryStatusAction` | `inquiries.manage` — New / Contacted / Closed |

### Order item updates — `src/lib/order-updates/actions.ts`

A chat-style thread on each order item (2026-11-11): text, an optional new count, and up to four
screenshots, stored in the private `item-updates` Storage bucket and served by `GET /api/item-updates/[updateId]/[index]` after the same access check.

| Action | Requires |
| --- | --- |
| `getItemUpdatesAction` | `orders.view`, narrowed in the service to items the actor can see (`orders.view.all`, or their own item). Returns the thread; image addresses point at `/api/item-updates/…` |
| `postItemUpdateAction` | `orders.view`, then per item: the team (`orders.view.all`) may post and set the count on any item; the assigned worker (with `orders.change_status`) may post on their own item unless cancelled, and set the count once accepted. FormData; screenshots checked by their bytes, compressed to WebP, metadata stripped. With `answersRequestId` (team only, needs text or a screenshot) it answers a screenshot request and closes it; a request already answered is refused |
| `requestScreenshotsAction` | `orders.view`, then only the item's assigned worker (with `orders.change_status`, item not cancelled). Optional message; one open request per item. Notifies the team (2026-11-11) |
| `requestWithdrawAction` | `orders.view`, then only the item's assigned worker (with `orders.change_status`) on a pending, processing or refill item. Optional reason; one open request per item; nothing on the item changes until the team acts. Notifies the team (2026-11-11) |
| `keepWithWorkerAction` | `orders.assign` — closes a "can't continue" request without changes (the worker carries on) and tells them |

### An outsourced worker's own team — `src/lib/team/actions.ts`

Members of the worker's own team and their split of the worker's order items (2026-11-17). No
permission key: every action requires a signed-in **outsourced worker** (`actor.outsourcedWorkerId`)
and touches only their own members, and only shares on items currently assigned to them; anything else
reads as not found. Private to the worker: no audit rows, and no admin screen reads these tables.

| Action | Requires |
| --- | --- |
| `addTeamMemberAction` | outsourced worker. Name, optional WhatsApp number |
| `updateTeamMemberAction` | outsourced worker, own member |
| `setTeamMemberActiveAction` | outsourced worker, own member. Deactivated, never deleted |
| `getMemberWorkAction` | outsourced worker, own member. Read: that member's shares on items still assigned to the worker |
| `assignShareAction` | outsourced worker, own active member, item assigned to them. The amount may not exceed what is left of the item's required amount (optional, no ceiling, on an item without a count); starts as Processing. A member may hold several parts of one item |
| `updateShareAction` | outsourced worker, own share. Amount (same limit) and progress (kept within the amount) |
| `setShareStatusAction` | outsourced worker, own share. Done (stamps the finish time) or back to Processing |
| `removeShareAction` | outsourced worker, own share |

### Own profile — `src/lib/profile/actions.ts`

The signed-in person's own account on /profile (2026-11-19). No permission key and no target id: both
act only on the session's own account. Both are recorded in the audit log.

| Action | Requires |
| --- | --- |
| `changePasswordAction` | signed in. Current password is re-checked first; the new one is 12 to 72 characters, matches the confirmation and differs from the current one |
| `savePaymentDetailsAction` | signed-in **outsourced worker**, own record. One free-text line up to 500 characters (empty clears it); admins see it on the worker's page |

---

## Server-side helpers

`src/lib/auth/authorize.ts` — the only authorization entry points.

| Function | Context | On failure |
| --- | --- | --- |
| `requireActor()` | Server Component | redirect `/login`, or `/account-inactive` |
| `requirePermission(key)` | Server Component | redirect `/forbidden?permission=…` |
| `requireAllPermissions(keys)` | Server Component | redirect to the first missing key |
| `requireScope(key)` | Server Component | as above; returns `ALL` or `ASSIGNED` |
| `authorizeAction(key)` | Action / Route Handler | `{ ok: false, reason, message }` |
| `authorizeAuthenticatedAction()` | Self-scoped action only | as above — signed-in and active, no permission key; the action must scope every write to `actor.user.id` |

`src/lib/auth/session.ts` — `getCurrentActor()`, memoised per request with React `cache()`. Uses
`supabase.auth.getUser()`, which revalidates the token; **not** `getSession()`, which trusts the cookie.
The identity is matched to a profile by the Supabase user id, never by email.

**What a page may send to the browser.** `orderVisibility()` / `redactOrderDetail()`
(`src/lib/orders/visibility.ts`) remove, on the server, anything the actor may not see — other workers'
items, prices, costs and the customer — *before* it reaches a client component. Hiding a value in the
UI is not enough: it would still be in the page payload.

---

## Data access

Every domain has a `queries.ts` of read functions. They perform **no** authorization: the caller
checks first. Every one selects explicit columns, and lists are paginated or capped
(`docs/ARCHITECTURE.md` §9). Reports use database aggregates only (`docs/ARCHITECTURE.md` §12, point 25).

---

## Request proxy — `src/proxy.ts`

Next.js 16 renamed `middleware.ts` to `proxy.ts`.

Responsibilities: refresh the Supabase session cookie (written `HttpOnly`, `SameSite=Lax`, and
`Secure` in production), and redirect obviously-unauthenticated visitors to `/login`.

**It is not an authorization boundary.** A Server Action is a POST to its page route, and a matcher
change can silently remove proxy coverage, so every page and action enforces its own permission.

---

## Not built

| Interface | Why |
| --- | --- |
| Order file upload and signed-URL issuance | No Supabase Storage bucket exists yet |
| Email / WhatsApp compose and send; the Meta WhatsApp **webhook** | No queue or provider is configured. The webhook, when built, needs signature verification (`WHATSAPP_APP_SECRET`) and replay protection |
| Report exports | Declined by the owner |
