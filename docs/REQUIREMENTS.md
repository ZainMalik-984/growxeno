# Requirement tracker

Every section of `docs/SPECIFICATION.md` (1–162), mapped to its implementation and evidence.

**Status values**

| Status | Meaning |
| --- | --- |
| `VERIFIED` | Implemented, and a check was actually run that demonstrates the acceptance criteria. |
| `IMPLEMENTED_UNVERIFIED` | Code exists, but the acceptance check has not been executed (usually because it needs a live database). |
| `IN_PROGRESS` | Partially built in the current phase. |
| `BLOCKED` | Cannot proceed until a listed dependency or decision is resolved. |
| `NOT_STARTED` | Future phase. Scope is preserved here, not dropped. |

**Current state (2026-09-21):** Phases 1–7, 9 and 10 are built, and Phase 8 (Notifications) is partially built — in-app
notifications, preferences, templates and the message-log viewer are real; email/WhatsApp dispatch is not, because
no Redis instance exists (see the Phase 8 section below). Phase 1 (Foundation) and Phase 2 (CRM — Buyers,
Customers, contacts; no pricing tiers, see D3) are complete. Phase 3 (Catalog — Categories, Services,
buyer price overrides) is complete. Phase 4 (Orders) is complete except order files, which need a
Supabase Storage bucket that does not exist in this project yet. Phase 5 (Worker Dashboard, Actions,
Profile) is complete except real file upload (same Storage gap) and an undecided performance metric.
Phase 6 (Daily Statistics) is complete. Phase 7 (Finance) is complete: expense categories/expenses,
buyer payments, worker payments, and the read-time (never stored) Buyer outstanding / Worker earnings
/ order profit computations. Buyer outstanding and Worker Profile's Earnings sections, previously
explicitly deferred, are now real. Worker Profile's Performance section remains deferred (no metric
decided). Phases 9 (Reports, Global search) and 10 (final quality gate, security-first) are built; the gate is **not fully met** (Storage and the email/WhatsApp queue). All eleven open business decisions (D1–D8, D10; D9 and D11
remain open with a documented interim default) that block earlier phases are now answered — see
"Open business decisions" below. A Supabase project **is** configured (region `ap-northeast-2`),
migrations are applied, the seed has run, and the database-backed checks below have been executed
against it.

**Update (2026-09-28):** this snapshot predates the post-Phase-10 Buyer removal. Everywhere above that
says "Buyer", "buyer price overrides", "buyer payments" or "Buyer outstanding" describes what was true
on 2026-09-21, not what is true now — `Buyer` and everything built on it were removed entirely,
owner-directed. See "Buyer removed entirely, and the order source simplified" under the Post-Phase-10
section below for the current, accurate state.

Evidence keys: `T` = automated test, `B` = production build, `L` = lint, `TC` = typecheck,
`E2E` = Playwright.

---

## Phase 1 scope — delivered in this run

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 4 | Users managed manually; Super Admin / Admin / Worker seeded but not hard-coded | VERIFIED | `prisma/seed.ts`, `prisma/schema/identity.prisma` | T: `permission-catalog.test.ts` asserts no role-name branch in authorization code |
| 5 | Fully dynamic RBAC; permissions in the database; no `role === "admin"` | VERIFIED | `src/lib/permissions/*`, `identity.prisma` | T: `permission-catalog.test.ts` "no hard-coded role checks" |
| 6 | Multiple roles per user; union of role permissions | VERIFIED | `resolve.ts` | T: `permission-resolution.test.ts` "multiple roles" |
| 8 | Granular permission catalog, able to grow | VERIFIED | `src/lib/permissions/catalog.ts` (84 keys) | T: `permission-catalog.test.ts` asserts every §8 key present |
| 9 | Direct user ALLOW | VERIFIED | `resolve.ts`, `access/service.ts`, access matrix UI | T: `permission-resolution.test.ts` |
| 10 | Direct user DENY | VERIFIED | same as above | T: DENY beats one role and several roles |
| 11 | Deterministic precedence, documented | VERIFIED | `resolve.ts`; `docs/PERMISSIONS.md` | T: 12 precedence tests |
| 12 | Effective access view with sources | VERIFIED | `/settings/users/[id]`, `access-matrix.tsx` | E2E: renders live decisions and sources; self-modification refused |
| 13 | RBAC models: users, roles, permissions, 3 join tables | VERIFIED | `prisma/schema/identity.prisma` | `prisma validate`; migration SQL generated |
| 14 | Supabase Auth; identity separate from profile | VERIFIED | `src/lib/supabase/*`, `src/lib/auth/*`, `src/proxy.ts` | E2E: real sign-in, wrong-password rejection, sign-out, redirect |
| 15 | Server-side authorization, centralized checks, Zod, no service key in browser | VERIFIED | `src/lib/auth/authorize.ts`, `src/lib/env.ts` | E2E + live RLS sweep: anon and publishable keys read **zero** rows from all 8 tables |
| 16 | Supabase as the platform | VERIFIED | Auth + PostgreSQL in use | Migrations applied, seed run, 84 permissions and 3 roles present |
| 17 | Prisma, organized schema | VERIFIED | `prisma/schema/` folder, one file per domain | `prisma validate` passes on the folder |
| 18 | Schema maintainability | VERIFIED | commented models in `prisma/schema/*` | Review; `docs/DATABASE.md` |
| 19 | `docs/DATABASE.md` documents every model | VERIFIED | `docs/DATABASE.md` | Covers all Phase 1 models |
| 20 | Prisma migrations, version controlled | VERIFIED | 3 migrations in `prisma/migrations/` | All applied with `migrate deploy`; `migrate status` reports no drift |
| 39 | Order status enum values fixed | NOT_STARTED (documented) | `docs/ORDERS.md` records the state machine | — |
| 64 | Audit log, not casually editable | VERIFIED | `prisma/schema/audit.prisma`, `src/lib/audit/record.ts` | Live rows written for every role/override change with the correct actor; no update/delete path in code |
| 80 | Nested navigation, exact section structure | VERIFIED | `src/lib/navigation/nav-tree.ts` | T: `navigation.test.ts` (11 tests) |
| 81 | Permission-aware navigation; hiding is not security | VERIFIED | `getNavigationFor`, `(app)/layout.tsx` | T: navigation filtering; E2E: server still blocks |
| 82 | Collapsible sections, persisted open state | VERIFIED | `sidebar.tsx`, `use-persisted-flag.ts` | T: `sidebar.test.tsx` expand/collapse + aria-expanded |
| 83 | Quiet sidebar, no neon/glow/excessive rounding | VERIFIED | `sidebar.tsx`, `globals.css` | Review against `docs/DESIGN_SYSTEM.md` |
| 84 | Route hierarchy | IN_PROGRESS | `src/app/(app)/**` — Phase 1 routes only, now including `/settings/users/new` | B: route table |
| 85 | Restrained breadcrumbs | VERIFIED | `components/ui/page.tsx` `Breadcrumbs` | Used on all settings pages |
| 92–103 | Editorial design system, anti-patterns avoided | VERIFIED | `globals.css`, `components/ui/*` | `docs/DESIGN_SYSTEM.md` lists every forbidden pattern and where it is enforced |
| 105 | Accessibility: semantic HTML, focus, labels, Escape | IMPLEMENTED_UNVERIFIED | throughout; native `<dialog>` for confirmation | T: sidebar aria assertions. Full audit is Phase 10 |
| 106–107 | Next.js/React/App Router/Tailwind/shadcn idiom, customized | VERIFIED | `package.json`, `components/ui/*` | B passes |
| 108 | React Hook Form + Zod | IN_PROGRESS | Zod used in actions and URL parsing; RHF installed, first form uses `useActionState` | TC |
| 111 | Deliberate timezone handling, documented | VERIFIED | `timestamptz` everywhere; policy in `ARCHITECTURE.md` §10 | Live pages render explicit UTC timestamps |
| 112 | Sonner for transient feedback only | VERIFIED | `app/layout.tsx`, editors | Persistent notifications are Phase 8 |
| 118 | No raw stack traces to users | VERIFIED | `src/app/error.tsx` shows digest only | Review |
| 121–123 | Vitest, Testing Library, Playwright configured | VERIFIED | `vitest.config.ts`, `playwright.config.ts` | 41 unit/component tests, 17 E2E pass (incl. write path) |
| 125 | Regression gate: typecheck, lint, tests, build | VERIFIED | `pnpm verify` | All four run clean this session |
| 126–128 | Project structure; logic out of components; organized data access | VERIFIED | `src/lib/<domain>/{queries,service,actions}.ts` | Review |
| 135–138 | Empty, loading, error states; accessible confirmation | IN_PROGRESS | `EmptyState`, `error.tsx`, `not-found.tsx`, `<dialog>` confirm | Loading states arrive with the first slow list (Phase 4) |
| 139–140 | Soft delete decided per entity; users deactivated not deleted | VERIFIED | `setUserActive`, documented in `DATABASE.md` | Rule 0 in resolver denies inactive users |
| 141–142 | `.env.example`, every variable documented | VERIFIED | `.env.example`, `docs/ENVIRONMENT.md` | No real secrets committed |
| 145–156 | Documentation set | VERIFIED | `docs/` — 11 documents | Each describes actual implementation and marks designed vs built |
| 157 | Phase 1 Foundation | IN_PROGRESS | 2026-09-11 run plus the 2026-09-15 remainder | Role CRUD, invite UI and password reset are now built; §105 (full accessibility audit) is explicitly Phase 10, and §84/§108/§135–138 remain incremental |
| 159 | Architecture documented before major code | VERIFIED | `docs/ARCHITECTURE.md` | Written before the application code in this run |

---

## Phase 1 remainder

Closed out on 2026-09-15: role CRUD, the in-app invite flow, and the password-reset /
email-verification code path. See the 2026-09-15 verification log below for what was actually run.

| § | Requirement | Status | Blocker / note |
| --- | --- | --- | --- |
| 7 | Role create / rename / duplicate / delete UI | VERIFIED | `access/service.ts` (`createRole`, `updateRole`, `duplicateRole`, `deleteRole`), `settings/roles/role-create-control.tsx`, `settings/roles/[id]/role-actions.tsx`. System roles refuse deletion; any role with assigned users refuses deletion (a reversible technical decision — an administrator must unassign it first, rather than the delete silently stripping it from everyone). Slug is assigned once at creation and never changes on rename. | T: `role-slug.test.ts` (slug generation, pure). E2E: create → rename → duplicate → delete against the live project, cleaning up after itself |
| 4 | Create-user **UI** and invitation flow | IMPLEMENTED_UNVERIFIED | `access/service.ts` `createUser`: creates the Supabase Auth identity via `inviteUserByEmail` (never sets a password — the invitee sets their own), then the profile and role assignments in one transaction; rolls back the auth identity if the database step fails. UI at `/settings/users/new`. The CLI path (`pnpm db:create-user`) is unchanged and still supported. | TC, B. E2E covers the form rendering and permission gating only — **not** submission, which would send a real email through the live Supabase project. Live send is NOT_RUN; see the note below |
| 14 | Password reset, email verification | IMPLEMENTED_UNVERIFIED | `/forgot-password` (request), `/auth/callback` (verifies the emailed `token_hash`/`type` via `verifyOtp`, starting a session), `/auth/reset-password` (sets the new password; also finishes a first-time invitation, which needs the identical "you have a session, set a password" step). `requestPasswordResetAction` always reports success, so it cannot be used to discover whether an address has an account. | TC, B. Requires a manual, one-time Supabase dashboard step this repo cannot perform: point the Confirm signup / Invite user / Reset password email templates at `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type={{ .Type }}&next={{ .RedirectTo }}` (see `docs/ACCOUNTS_AND_CREDENTIALS.md`). Until that template change and SMTP are both configured, the code path works but no email actually arrives — NOT_RUN end-to-end for that reason, consistent with how this document already treats other unconfigured integrations |
| 15 | RLS applied and tested | VERIFIED | Applied. Verified from outside: `anon` and publishable keys get `42501` on all 8 tables, 0 grants remain. A hardening migration was added after the sweep found `_prisma_migrations` world-writable. |
| 20 | Migrations applied | VERIFIED | 3 of 3 applied to the live project. |
| 105 | Full accessibility audit | NOT_STARTED | Phase 10. |

Note on §4: sending a live invitation was deliberately not exercised end-to-end here, the same way
`pnpm db:create-user` was previously verified without this document showing a transcript of a real
email inbox — doing so would create a real Supabase Auth identity and send a real email as a side
effect of a documentation task. The code path is typechecked, the form is covered by E2E for
rendering and permission gating, and `createUser`'s rollback-on-failure was read-reviewed. Treat a
first real invite send as the acceptance check before relying on this in production.

---

## Phase 2 (CRM) — delivered 2026-09-15, corrected same day

**Superseded, post-Phase-10 (2026-09-28): every Buyer-related row below (§3, §46, §47, §48, and the
Buyer parts of §80/§84/§15) describes what WAS true, not what is true now.** Buyer, BuyerContact and
BuyerPricing were removed from the system entirely — owner-directed, confirmed directly: "Remove the
Buyer category from order and from system." See the "Buyer removed entirely" entry after Phase 10,
below, for the current, accurate record. This table is left as delivered-history, not corrected in
place, the same discipline as every other superseded decision in this document.

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 3 | Buyer and Customer are distinct models, not merged | VERIFIED | `prisma/schema/crm.prisma` — `Buyer`, `Customer` are separate tables; `Customer.buyerId` is nullable | `prisma validate`; a customer can be created with no buyer (tested E2E) |
| 46 | Buyer profile: name, type, active status, email, WhatsApp, contacts, credit limit, notes | VERIFIED | `Buyer` model, `/buyers/[id]` | E2E: create, edit, deactivate/reactivate against the live project |
| 46 | Buyer contacts | VERIFIED | `BuyerContact`, `buyer-contacts-editor.tsx` | E2E: add, edit, primary flag, remove |
| 46 | Buyer default pricing tier, total orders, total spent, outstanding balance, payment/order history, associated Customers | IN_PROGRESS | **No pricing tier** — see D3 below; a `PricingTier` model was briefly built, then removed at the owner's direction (docs/ARCHITECTURE.md §12). Total orders/spent/history and outstanding balance are explicitly **not computed** — Orders (Phase 4) and the ledger (Phase 7) do not exist. The UI states this plainly rather than showing a fabricated zero | Review: `/buyers/[id]` "Account" section |
| 47 | Per-service buyer override | VERIFIED | `BuyerPricing` (Phase 3, needed `services` to exist), `/buyers/[id]` "Pricing" section | E2E: set and clear an override |
| 48 | Buyer balance/account: credit limit, current balance, available credit, outstanding, ledger-backed (not UI-only) | IN_PROGRESS | `Buyer.creditLimit` + `creditLimitCurrency` stored. Current balance/available credit/outstanding are correctly **not invented** ahead of the Phase 7 ledger the specification requires as their source of truth | — |
| 49 | Customer profile: name, type, associated buyer, email, phone, notes, orders, last order | IN_PROGRESS | `Customer` model and `/customers/[id]` cover everything except orders/last order (Phase 4) | E2E: create, edit, delete |
| 80 | CRM nav section: Buyers, Customers, Contacts | VERIFIED | `src/lib/navigation/nav-tree.ts` — all three flipped from `implemented: false` to `true` | T: `navigation.test.ts` (unchanged, still green); E2E navigates each route |
| 84 | Routes `/buyers`, `/buyers/[id]`, `/customers`, `/customers/[id]` | VERIFIED | Built as specified. `/buyers/new`, `/customers/new` and `/contacts` added — not in the Section 84 example list, but consistent with it (Contacts is in the Section 80 nav example; `/new` is an ordinary sub-route, not a query-parameter duplicate) | B: route table |
| 15 | RLS on the CRM tables | VERIFIED | `20260915224500_enable_rls_crm`, then `20260915234500_remove_pricing_tiers_add_catalog` / `20260915234600_enable_rls_catalog` | Live sweep: `anon` key gets `42501` on `buyers`, `buyer_contacts`, `customers`, `buyer_pricing`; confirmed `pricing_tiers` no longer exists (`PGRST205`) |
| D1 | Currency decision, needed before any Phase 2 money column | VERIFIED (answered) | See "Answered" under Open business decisions below | `credit_limit` + `credit_limit_currency` columns on `Buyer` |

**Same-day correction:** this phase originally built a `PricingTier` model (named tiers like "Gold" a
Buyer could default to, seeded from Section 47's examples). The owner clarified their actual pricing
model does not use tiers at all — see D3 below — so the table, its UI (`/buyers/pricing-tiers`), and
every reference were removed via a follow-up migration before Phase 3 started. Money serialisation,
permission checks (all under existing `buyers.*`/`customers.*` catalog keys — none needed adding),
and the transaction+audit pattern all follow `src/lib/access/service.ts` exactly; the shared
`ServiceResult`/`ServiceRejection`/`runTransaction` pieces were extracted from it into
`src/lib/db/transaction.ts` so Buyers, Customers, Categories and Services do not each redefine them.

## Phase 3 (Catalog) — delivered in this run (2026-09-15)

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 50 | Categories, separate from services | VERIFIED | `Category` model, `/categories` (create, rename, delete) | E2E |
| 50 | Services, belonging to a category | VERIFIED | `Service` model, `/services`, `/services/new`, `/services/[id]` | E2E: create, edit, deactivate/reactivate, delete |
| 24 | Service "Worker cost" | NOT_STARTED (by design) | Deliberately not a field on `Service` — specification §24 puts it on the Order Item, snapshotted per assignment. See docs/DATABASE.md "Two [now three] planned decisions" | — |
| 84 | Routes `/services`, `/categories` | VERIFIED | Built as specified. `/services/new`, `/services/[id]` added (necessary CRUD, not a filtering duplicate) | B: route table |
| 15 | RLS on the catalog tables | VERIFIED | `20260915234600_enable_rls_catalog` | Live sweep: `anon` key gets `42501` on `categories`, `services`, `buyer_pricing` |
| D3 | Pricing precedence | VERIFIED (answered) | See "Answered" below | `BuyerPricing` override, else `Service.basePrice` — no tier layer |

## Phase 4 (Orders) — delivered 2026-09-16, except order files

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 21, 22 | Order model: number, source, buyer, customer, dates, status, total, notes, created-by | VERIFIED | `Order` model, `/orders`, `/orders/new`, `/orders/[id]` | E2E: full lifecycle |
| 23 | Generic order source (DIRECT/WHOLESALE/MANUAL/OTHER); no Fiverr-specific field | VERIFIED | `OrderSource` enum; `externalReference` is plain text | Review — no Fiverr string anywhere in code, per the Absolute Fiverr Rule |
| 24 | Order Item: service, category, worker, description, deadline, selling price, worker cost, status, notes-via-order-notes, link | VERIFIED | `OrderItem` model | E2E |
| 24 | Order Item files | NOT_STARTED | No Supabase Storage bucket configured — see docs/ARCHITECTURE.md §12 point 12 | — |
| 25, 27, 133, 134 | Order Item links: normalized storage, URL/domain/path search | REMOVED | Owner request, 2026-12-25: an item keeps its single link (`order_items.channel_link`); do not rebuild multiple links | — |
| 26, 28 | Order search and filtering: id/number, buyer, customer, worker, service, category, source, deadline dates, assigned/overdue/due-this-week, amount range, free text | VERIFIED | `src/lib/orders/queries.ts` `listOrders`; combined item-level predicates use one correlated `EXISTS`, not independent joins (docs/ORDERS.md §8) | E2E; review |
| 29, 30 | Filter UX (search + status prominent, rest behind "More filters"); URL state | VERIFIED | `OrderFilterBar` | Review |
| 31, 32, 35, 36, 37 | Server-side filtering, indexed, no N+1, bounded dashboard queries | VERIFIED | Prisma `where`/`select`/`_count`; `getOrderCounts` is aggregate-only | Review |
| 33, 34 | Pagination (offset, bounded, deterministic); indexes on real query columns | VERIFIED | `ORDERS_PAGE_SIZE`/`MAX_PAGE_SIZE`; indexes listed in docs/DATABASE.md | Review |
| 38 | Realtime — narrow, only where valuable | NOT_STARTED | Deferred, as the specification itself allows | — |
| 39, 40, 41 | Order statuses, workflow, item status independent of order status | VERIFIED | `src/lib/orders/state-machine.ts` | T: 13 unit tests covering every transition, including the worker-restricted subset |
| 42 | Process Order: validate, transaction, activate items, activity, audit, outbox intent, no provider call in the transaction | VERIFIED | `processOrder()` | E2E |
| 62 | Order notes, distinct from activity | VERIFIED | `OrderNote` | E2E |
| 64 | Activity feed: who/what/entity/time/before/after | VERIFIED | `OrderActivity`, written alongside every `AuditLog` row | E2E |
| 15 | RLS on the Orders tables | VERIFIED | `20260916025400_enable_rls_orders` | Live sweep: `anon` key gets `42501` on all seven new tables |
| D3 note | Order Item pricing is snapshotted, not recomputed; outsourced worker is a distinct login-less record; Fiverr order = `source: MANUAL` | VERIFIED | Built exactly as recorded when D3 was answered (see "Answered" above) | Review; docs/ARCHITECTURE.md §12 points 11–12 |

Two small, reversible additions beyond the specification's literal Section 21 list, both because
Order Items needed them to function at all: `OutsourcedWorker` (`workers.*` permissions; `/outsourced-workers`)
and `NotificationOutbox` (write-only until Phase 8 has a dispatcher).

## Phase 5 (Worker Dashboard, Actions, Profile) — delivered 2026-09-16

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 43 | Worker dashboard: new/active/due today/overdue/recently completed work | VERIFIED | `getMyWorkSummary()` in `src/lib/workers/queries.ts`; rendered on `/dashboard`'s "Your work" section for anyone holding `orders.view`, not only a Worker-role user | E2E: `dashboard shows a Your work section` |
| 43 | Important notifications on the dashboard | NOT_STARTED | Needs Phase 8's notification system | — |
| 44 | Open assigned work, Start Work, Change allowed item status, Mark work complete | VERIFIED | Already built in Phase 4 (`OrderItemsPanel`'s "Move to" control, restricted by `WORKER_ITEM_TRANSITIONS`) — Phase 5 confirmed the labels map onto it and added no new code | Review |
| 44 | Add Note | VERIFIED | `orders.comment` — built in Phase 4, unchanged | E2E (Phase 4 suite) |
| 44 | Upload Files | NOT_STARTED | No Supabase Storage bucket exists (docs/ARCHITECTURE.md §12 point 12) | — |
| 44 | Request Revision | SCOPED OUT | `REVISION` stays a reviewer/administrative transition, not worker-triggerable — a Phase 4 decision (`WORKER_ITEM_TRANSITIONS` excludes it) left standing rather than reopened. A worker who needs a revision uses Add Note instead | docs/ORDERS.md §11 |
| 44 | Workers must not automatically receive financial information | VERIFIED | The seeded Worker role holds no `finance.*`, `buyers.payments.*` or `workers.payments.*` key; the Worker Profile page shows no pricing data | Review |
| 45 | Worker profile: name, identity, roles | VERIFIED | `getWorkerProfile()`, `/workers/[id]` | E2E |
| 45 | Categories/services | VERIFIED | Distinct `OrderItem.categoryId` for that worker | E2E |
| 45 | Active/completed/pending work | VERIFIED | Same `getMyWorkSummary()` as the dashboard | E2E |
| 45 | Performance | NOT_STARTED | No metric has been decided; showing one now would be fabricated | — |
| 45 | Daily statistics | NOT_STARTED | Phase 6 | — |
| 45 | Payments | NOT_STARTED | Phase 7 | — |
| 45 | Activity | VERIFIED | `OrderActivity` rows where `actorId` is this worker | E2E |
| 45 | Access to sensitive sections is permission-controlled | VERIFIED | New scope pair `workers.view` / `workers.view.all` (widensScopeOf), added to the catalog this phase; `/workers` (the roster) needs `.all`, `/workers/[id]` needs `.all` OR to be your own profile | Review; T: `permission-catalog.test.ts`, `permission-scope.test.ts` (both pre-existing, unaffected) |

One permission catalog addition: `workers.view.all` (widens `workers.view`), matching the existing
`orders.view`/`.all` and `workers.stats.view`/`.all` pattern. The seeded Worker role gained plain
`workers.view` (self-profile only) — re-run `pnpm db:seed` after pulling this phase to sync it, the
same as any catalog change.

## Phase 6 (Daily Statistics) — delivered 2026-09-16

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 51 | Manually entered, per user per day; never inferred from Orders | VERIFIED | `DailyStat` model (`prisma/schema/statistics.prisma`) — no query joins it against `orders`/`order_items` | Review; E2E |
| 52 | Fields: Orders, Completed, Pending, Revenue | VERIFIED | `orders`, `completed`, `pending` (Int); `revenue`+`revenueCurrency` (money pair, D1) | E2E |
| 53 | Add / edit / delete | VERIFIED | `createDailyStatAction`/`updateDailyStatAction`/`deleteDailyStatAction`, `/daily-stats` single-entry dialog | E2E |
| 53 | Bulk entry | VERIFIED | `bulkUpsertDailyStatsAction` — one row per active user for one date, saved in one transaction; only rows an admin actually edits are submitted (an early draft submitted every user's untouched zero row — caught by the bulk-entry E2E test, fixed) | E2E |
| 53 | Copy previous day | VERIFIED | `copyPreviousDay()` — copies rows from the prior calendar day onto the target day, skipping users who already have a target-day row (never overwrites) | E2E |
| 53 | Date filtering, user filtering, historical records | VERIFIED | `listDailyStats` filters + pagination; `DailyStatsFilterBar` | E2E |
| 53 | Export | VERIFIED | `/daily-stats/export` (Route Handler, CSV, same filters/scope as the list) — the first `.export` permission implemented anywhere in this codebase | Review |
| 53 | Performance charts | VERIFIED | Two Recharts views (orders vs. completed/day; revenue/day by currency) — each answers a question Section 55 names, not decorative | Review |
| 54 | Efficient table (Date, User, Orders, Completed, Pending, Revenue) | VERIFIED | `/daily-stats` Entries table | E2E |
| 54 | Fast bulk entry without opening many pages | VERIFIED | One table, every active user, one "Save all" | E2E |
| 55 | Today / 7 / 30 / 90 days / custom range | VERIFIED | `resolveStatsRange()` (pure, unit-tested) | T: 6 tests |
| 55 | Orders/day, Completed/day, Revenue, User comparison | VERIFIED | Charts (orders/completed, revenue) + a "By user" totals table (a table, not a chart — no chart answers a distinct-enough question here yet) | Review |
| 55 | Productivity trends | NOT_STARTED | No metric decided; would need Phase 7/definition work to mean something beyond the raw counts already shown | — |
| D10 | Duplicate (user, date) entry: reject, replace, or sum | VERIFIED (answered) | **Reject** — `@@unique([userId, statDate])`; the service returns "already has an entry for this date, edit it instead" | Review; E2E |

One permission-catalog note: no new keys were needed — `daily_stats.view`/`.view.all`/`.create`/
`.edit`/`.delete`/`.export` already existed in the catalog since Phase 1, unused until now.

Two bugs found and fixed during this phase's own verification, both from E2E testing catching what
review missed: (1) the revenue/day chart's day labels used `Intl.DateTimeFormat` without
`timeZone: "UTC"`, showing the wrong calendar day in a non-UTC browser timezone; (2) `prisma migrate
dev` for this phase's own migration silently dropped Phase 4's hand-added `order_item_links` trigram
index (Prisma cannot represent it, so it diffs it away as "extra") — restored in a follow-up
migration, `20260916223200_restore_order_item_links_trgm_index`, and flagged in
docs/DEVELOPMENT.md as a standing hazard for every future migration, not a one-time fix.

## Phase 7 (Finance) — delivered 2026-09-17

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 56 | Revenue tracking (Selling Amount) | VERIFIED | `REVENUE_RECOGNIZED_STATUSES`/`getFinanceSummary`/`listRecognizedOrders` in `src/lib/finance/queries.ts` — recognised on `Order.deliveredAt` (D4) | E2E: Finance overview |
| 56 | Cost tracking (Worker Cost, Other Cost) | VERIFIED | `OrderItem.workerCost` (earned per D5), `Expense` (optionally order-linked, D-note above) | E2E |
| 56 | Profit = Selling − Worker Cost − Other Cost | IN_PROGRESS (by design) | Computed only when an order's revenue/worker-cost/expense figures share one currency (`hasOtherCurrencyCosts`); otherwise shown as separate per-currency figures, per D1's no-conversion rule. Not a partial build — this is the correct behaviour given the confirmed USD/PKR split | E2E: `/finance/profit`, order Financials section |
| 57 | Financial truth from transaction records, not a UI-only balance | VERIFIED | No stored balance field anywhere in `finance.prisma`; `getBuyerOutstanding`/`getWorkerEarnings` aggregate `Order`/`OrderItem`/`BuyerPayment`/`WorkerPayment` at read time | Review; E2E asserts the adjusted (not original) worker cost appears |
| 58 | Worker payments recorded, worker earned/paid/outstanding visible; payment tracked per task | VERIFIED (not yet used with a real payment) | `WorkerPayment` + `WorkerPaymentAllocation`, `getWorkerEarnings()`, the worker's Payments tab (2026-12-28 entry below) | `tests/unit/worker-payments.test.ts`, `tests/component/pay-worker-dialog.test.tsx` |
| 59 | Buyer payments recorded, allocation to orders, payment history | VERIFIED | `BuyerPayment` (nullable `orderId`, admin's choice per payment — D6), Buyer profile "Account"/"Orders" sections | E2E: record → delete |
| 60 | Expenses: category (configurable), amount, date, description, attribution | VERIFIED | `ExpenseCategory` (seeded + admin-manageable, deactivate not delete), `Expense` (optional `orderId`, reported separately from revenue) | E2E: create category → deactivate; create/edit expense (order-scoped and standalone) |
| 61 | Ledger — single source of truth, no drift between a stored number and transaction history | VERIFIED (by design, no separate table) | No `financial_transactions` table exists; see `docs/DATABASE.md`'s "No financial_transactions ledger table" and `docs/ARCHITECTURE.md` §12 point 18 for why a second table was rejected in favour of computing from existing records | Review |
| 48 | Buyer credit limit, current balance, outstanding, ledger-backed | VERIFIED (outstanding); D7 answered (no enforcement) | `getBuyerOutstanding()` on the Buyer profile; `Buyer.creditLimit` remains stored-but-unenforced, now a settled answer rather than an interim default | E2E: Buyer profile Account section |
| 45 | Worker Profile "Payments" section | VERIFIED | Worker/Outsourced-Worker profile "Earnings" section (Earned / Paid / Outstanding), gated on `finance.worker_payments.view` OR viewing your own profile | E2E |
| 41, 44 | Admin-only escape hatch: flag a `COMPLETED` item back to `REVISION` | VERIFIED | `ITEM_TRANSITIONS.COMPLETED = ["REVISION"]`; `WORKER_ITEM_TRANSITIONS.COMPLETED` unchanged (`[]`) — a worker can never self-reopen their own completed work | T: `order-state-machine.test.ts` |
| — | Order cancellation with partial outsourced work, adjustable cost, stop-work notification | VERIFIED | `cancelOrderItemWithAdjustedCost()`, `CancelWithAdjustmentDialog`, a `NotificationOutbox` row (`order_item.stop_work_requested`) — see the D5/D8 note above | E2E: full scenario, asserts the adjusted (not original) amount appears in the worker's Earnings |
| — | `Order.refunded` (whole-order boolean, no partial refund) | VERIFIED | `Order.refunded`, `RefundToggle`, gated on `finance.buyer_payments.manage` | E2E: toggle twice |
| 15 | RLS on the Finance tables | VERIFIED | `20260917170200_enable_rls_finance` | Live sweep: anon-key curl gets `42501` on all four new PostgREST endpoints |
| D2 | Rounding rule | VERIFIED (answered) | Half-up to 2 decimals, `roundMoney()` | T: `finance-money.test.ts` (7 tests) |
| D4 | Revenue recognition timing | VERIFIED (answered) | On delivery — `Order.deliveredAt` | See "Answered" above |
| D5 | Worker earning recognition | VERIFIED (answered) | Per Order Item, on `COMPLETED` or adjusted `CANCELLED` | See "Answered" above |
| D6 | Buyer payment allocation | VERIFIED (answered) | Admin picks per payment; nullable `orderId` | See "Answered" above |
| D7 | Credit limit enforcement | VERIFIED (answered) | No enforcement, now a settled answer | See "Answered" above |
| D8 | Corrections policy | VERIFIED (answered) | Edit in place (Expense); hard delete + re-enter (payments); audit log is the history | See "Answered" above |

One permission-catalog note: **zero new keys were needed.** Every `finance.*` key this phase uses
(`finance.view`, `finance.revenue.view`, `finance.expenses.*`, `finance.profit.view`,
`finance.buyer_payments.*`, `finance.worker_payments.*`) already existed in the catalog since Phase 1,
unused until now. `Order.refunded` reuses `finance.buyer_payments.manage` rather than adding a
dedicated key for one boolean toggle.

Real-world workflow detail gathered during this phase's planning conversation, beyond the
specification's literal field lists, and now built exactly as described: per-item worker earning
independent of order completion; the "flag a completed item for redo" need; the detailed
order-cancellation-with-partial-outsourced-work scenario; lump-sum (not itemized) worker payments;
expenses attributable to an order but reported separately from revenue; revenue typically USD while
worker cost/expenses are typically PKR. See the "Answered" decisions above for the full reasoning
behind each.

## Phase 8 (Notifications) — PARTIALLY delivered 2026-09-18

Section 72 mandates Redis + BullMQ. **No Redis exists in this project.** A local `brew install redis`
was attempted and aborted: this Mac is on macOS 26, Homebrew has no bottle for `redis` or `openssl@3`,
and it began compiling LLVM/Rust from source (30–90+ minutes). The owner chose to **defer the queue**
and build everything that does not need it. Full account: docs/NOTIFICATIONS.md §7.

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 65 | Centralized notification system, event list | VERIFIED | `NotificationEvent` enum; `emitNotificationEvent()` (`src/lib/notifications/service.ts`) called only from `orders/service.ts`. Wired: `ORDER_ASSIGNED`, `ORDER_PROCESSED`, `ORDER_STARTED`, `ORDER_REVISED`, `ORDER_COMPLETED`, plus `ORDER_ITEM_STOP_WORK_REQUESTED` (addition, formalizing Phase 7's outbox event) | E2E: assign + process notifies the assigned worker |
| 65 | `ORDER_CREATED`, `DEADLINE_24H/6H/TODAY`, `ORDER_OVERDUE`, `PAYMENT_DUE` | NOT_STARTED | Enum members exist; nothing emits them. Deadline events need a recurring scheduler (same blocked decision as the queue); `PAYMENT_DUE` has no data model (no payment-due date on `Order`) and inventing one was not asked for; `ORDER_CREATED` has no obvious personal recipient | — |
| 66 | Channels decided by one system, logic not duplicated per feature | VERIFIED (in-app) | Preferences checked inside `emitNotificationEvent()` | T: `notification-events.test.ts` |
| 67 | In-app notification centre: title, message, type, recipient, read state, time, entity ref, action URL, easy unread view | VERIFIED | `Notification` model, `/notifications`, header bell with unread count, mark read / mark all read | E2E |
| 68 | Email via Resend | NOT_STARTED | `EmailProvider` interface + `UnconfiguredEmailProvider` (always `FAILED`, never a fake success). No `RESEND_API_KEY`, and no queue to dispatch through | T: none needed; review |
| 69 | WhatsApp via Meta, provider layer | NOT_STARTED (interface only) | `WhatsAppProvider` + `UnconfiguredWhatsAppProvider`; template model stores Meta name/language | Review |
| 70 | Templates with validated variables | VERIFIED | `NotificationTemplate` (one per event+channel), `/communication/templates`; `validateTemplateVariables()` rejects unknown placeholders and declared-but-unused variables at save time; `renderTemplate()` throws on a missing value (unit-tested; nothing calls it yet — nothing dispatches) | T: 8 tests; E2E: create → edit → deactivate → delete, and unknown placeholder rejected |
| 71 | Message logs | IMPLEMENTED (schema + viewer), empty by design | `MessageLog`, `/communication/message-logs` (`message_logs.view`) | E2E: page renders. Nothing writes a row until a dispatcher exists |
| 72 | Async messaging via Redis + BullMQ | **BLOCKED** | Not built. `notification_outbox` rows accumulate as `PENDING` (durable intent, unchanged from Phase 4) | — |
| 73 | Retries, stored failures, admin inspection | BLOCKED | Depends on 72 | — |
| 74 | Per-event, per-channel preferences, system default + user override | VERIFIED | `NotificationPreference` (absence = default), defaults match §74's example exactly, self-service table on `/notifications` | T: defaults test; E2E: toggle survives reload |
| 15 | RLS on the Messaging tables | VERIFIED | `20260918142500_enable_rls_messaging` | Live: anon key gets `42501` on all four new tables |
| 38 | Supabase Realtime for the bell | NOT_STARTED | Needs a new, reviewed RLS policy scoped to `recipient_id = auth.uid()`; not added under time pressure. The bell is server-rendered on each navigation | — |

Also this phase: `authorizeAuthenticatedAction()` (`src/lib/auth/authorize.ts`) for self-scoped
actions needing no permission key; `NotificationOutbox.eventType` converted from free text to the new
enum by a hand-edited migration that preserved the 29 existing rows; **zero new permission-catalog
keys** (`communications.*`, `templates.*`, `message_logs.view` all pre-existed since Phase 1).
Templates are hard-deletable (unlike `Expense`, nothing depends on one surviving), which also keeps
the E2E suite idempotent against the `(event, channel)` unique constraint.

## Phase 9 (Reports) and Global search — delivered 2026-09-19

Owner direction for this phase: **no exports** (spec §75's "export where authorized" deliberately not
built — `reports.export` stays reserved and unused), **global search required, optimized, and cheap to
run**. The report contents were left to sensible defaults.

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 75 | Sales report | VERIFIED | `/reports/sales`: recognized revenue by day/week/month, top buyers, top services — per currency, refunded excluded. Needs `reports.sales` **and** `finance.revenue.view` | Live-data check against hand-computed totals; E2E renders |
| 75 | Orders report | VERIFIED | `/reports/orders`: created per period, by status, by source, delivered count, average hours to deliver, on-time %, overdue now | Live-data check (4 delivered, 50% on time, 27 h average) |
| 75 | Workers report | VERIFIED | `/reports/workers`: completed / cancelled / open / overdue per internal and outsourced worker; earned, paid, outstanding only with `finance.worker_payments.view` | Live-data check; money hidden without the permission |
| 75 | Buyers report | VERIFIED | `/reports/buyers`: orders, last order, revenue, paid, outstanding (money needs `finance.revenue.view` + `finance.buyer_payments.view`) | Live-data check |
| 75 | Customers report | VERIFIED | `/reports/customers` | Live-data check |
| 75 | Profit report | VERIFIED | `/reports/profit`: revenue, outsourced worker cost and expenses per period, separate per currency; **net shown only when a period is entirely one currency** (D1), otherwise "not netted". Needs `reports.profit` + `finance.profit.view` | Live-data check: mixed-currency days not netted, single-currency day nets |
| 75 | Expenses, worker payments, buyer payments, daily statistics | VERIFIED (as totals + links) | `/reports` overview shows range totals per currency and links to the existing full pages under Finance / Daily Statistics rather than duplicating them | Live-data check |
| 75 | Date ranges | VERIFIED | Presets + custom range on every report | E2E |
| 75 | "Do not run huge expensive report queries unnecessarily" | VERIFIED | Every figure is a database aggregate (no fetch-and-sum); ranges capped at 366 days (`clampRange`, with a visible notice); time-series bucket chosen from the range (`chooseBucket`) so a year is never 365 rows; top-N limits; independent aggregates run in parallel | T: `report-range.test.ts`; E2E: oversized range is clamped |
| 75 | Export | NOT BUILT (owner: not needed) | — | — |
| 76 | Global search, Ctrl/Cmd+K, categorized, permission-aware | VERIFIED | `GET /search` + `GlobalSearch` dialog. Orders (number, external reference), Buyers (name, email, phone, contacts), Customers, Workers (internal + outsourced), Services, Categories. A category the actor cannot view is never queried; orders respect the assigned-only scope | Live-data check (name, reference, phone-fragment, no-permission, wildcard, 1-char); E2E |
| 76 | Search cost controls | VERIFIED | Client: nothing sent below 2 characters or while closed, 250 ms debounce, superseded requests aborted, in-memory cache per term. Server: 80-char cap, 5 hits per category, explicit `select`, one parallel round trip, `no-store`. Database: 18 trigram GIN indexes declared in the schema | E2E: one request for a typed word, zero for a repeated term; `EXPLAIN` shows each trigram index used |

Also this phase:
- **`OrderItem.finishedAt`** (migration `20260918230633_add_search_indexes_and_item_finished_at`): stamped on COMPLETED/CANCELLED, cleared on reopen, backfilled. Reports and Finance's worker-cost range now use it instead of `updatedAt`, which moved on any edit (this fixes a latent inaccuracy in Finance's Overview, not only the new reports).
- **The recurring trigram-index migration hazard is fixed at the source.** Prisma can declare `gin_trgm_ops` indexes in the schema; declaring them (the original and 17 new) made the generated migration contain no `DROP INDEX`. Previously hand-editing was needed in Phases 6, 7 and 8.
- **Zero new permission-catalog keys** (`reports.*` all pre-existed). Global search needs none of its own: each category is gated by the permission that already governs viewing it.
- A search-dialog bug found while testing: pressing Ctrl+K while the dialog was open called `showModal()` twice and threw. Guarded.

Not built, on purpose: report exports; charts (proportional bars in tables instead, no chart library); saved report filters.

## Phase 10 (Final quality gate) — delivered 2026-09-21, security-first

Owner direction: *make sure strictly that the database and private data are not exposed in any API.*
So this phase is led by a data-exposure audit; full findings and fixes are in `docs/SECURITY.md`.

| § | Requirement | Status | Implementation | Evidence |
| --- | --- | --- | --- | --- |
| 158 | Security: RLS works; service secret stays server-side; financial data restricted; workers cannot access unauthorized records; audit logging | VERIFIED | RLS on 30 tables, no policies; `pnpm security:audit` (20 checks vs. the live project with only the public key); `pnpm security:secrets` (13 secret values vs. browser bundle, committable files, git history); `redactOrderDetail`, `workers.view.all` gating | Audit: 20 pass, 1 fail (open signup — a dashboard setting, §below), 1 warn; secrets: clean; E2E as a real Worker: 10/10 |
| 158 | Authorization works | VERIFIED | Every one of 74 Server Actions authorizes | T: `api-doc.test.ts` fails if an action lacks an authorization call or is missing from `docs/API.md` |
| 105 | Accessibility | VERIFIED (automated) | WCAG 2.0/2.1 A + AA via axe-core on the login page, all 33 application pages, and the opened dialogs (order detail, add item, add expense, new template, add daily stat, search, notifications, user menu). Fixed: contrast tokens, 16 unlabeled inputs, a wrong ARIA role | E2E `accessibility.spec.ts`. **Automated checks find only part of the problems** — keyboard-only and screen-reader passes were not done |
| 153 | API.md complete and accurate | VERIFIED | Generated from the code: 74 actions with required permission, 3 route handlers | T: `api-doc.test.ts` |
| 155 | DEPLOYMENT.md, ENVIRONMENT.md complete | VERIFIED | Security configuration steps; Phase 8 variables and which are unread | Review |
| 143 | Deployment hardening | VERIFIED (code) | Security headers, HSTS in production, no `X-Powered-By`, no browser source maps | E2E `security.spec.ts` |
| 118, 119 | Sentry, PostHog | **OUT OF SCOPE** (owner decision, 2026-09-21) | Removed from the plan; nothing to build or verify | — |
| 4, 15 | Least-privilege database runtime role | NOT BUILT | Needs creating database roles in the Supabase project (owner action). Documented as proposed since Phase 1 | — |
| 158 | Storage; Communication (email, WhatsApp, queue, retries); Files | NOT MET | Unchanged — no Storage bucket, no queue. The gate's "Communication" and "Storage" lines cannot be ticked | — |
| 158 | Daily stats "Export"; Reports "Export" | Daily stats: VERIFIED. Reports: declined | | — |

**The final quality gate is not fully met, and this document does not claim it is.** Unmet: Storage
(files) and the email/WhatsApp queue with retries. Each has its blocker recorded. Open
items that need a person are in `docs/SECURITY.md` §5 — chiefly turning off open self-signup in Supabase
and rotating the Super Admin password.

Findings fixed this phase, by severity (details in `docs/SECURITY.md` §3): **High** — a worker assigned
to one item received every item's price and cost plus the buyer, customer and total; the orders list
leaked buyer/customer/amount and loaded every party's name into filters; stored XSS through `javascript:`
links. **Medium** — open redirect (`/\evil.com`); outsourced workers' details readable by any Worker; no
security headers; session cookie readable by scripts; `SETUP_LOG.md` (a live password) not git-ignored.
**Low** — 31 extension functions on the public RPC surface; 3 dependency advisories; 8-character password
minimum.

Zero new permission-catalog keys; two existing keys changed meaning (`docs/PERMISSIONS.md`).

## Post-Phase-10: Fiverr accounts, gigs, Customer autocomplete, Order Item redesign, Buyer removal — delivered 2026-09-27–28

Not part of the original 10-phase specification — an owner-directed business-workflow refinement of
Orders, confirmed directly across four messages (2026-09-27–28: the third, "do the order item
redesign," meant proceed with what was already confirmed rather than re-ask; the fourth directed
removing Buyer and simplifying the order source, resolved via one clarifying question — full data
loss vs. keep-the-tables — answered "full removal, including the database tables"). All of it is
now built.

| Area | Status | Implementation |
| --- | --- | --- |
| Fiverr accounts (the business's own seller profiles, several of them) | DELIVERED | `fiverr_accounts` table; name, email, PayPal email; PayPal password AES-256-GCM-encrypted at rest (`src/lib/crypto/secret-box.ts`), never returned by list/detail queries, revealed only via a separate `fiverr_accounts.credentials.view`-gated action that audits every call |
| Gigs per Fiverr account, one shared Gigs page | DELIVERED | `fiverr_gigs`; `/fiverr-accounts/gigs` lists every active gig with its own two-line (impressions, clicks) Recharts chart |
| Daily gig statistics, entered manually | DELIVERED | `fiverr_gig_stats`, one row per (gig, day); duplicate-day entry refused, same rule as `daily_stats` (D10) |
| Order → Fiverr account link | DELIVERED, later tightened | `orders.fiverr_account_id`, nullable, `ON DELETE SET NULL`. Originally asked for on the order form whenever Source ≠ Direct; since the order-source simplification below, required by the service layer when `source = FIVERR` and forced to `null` when `source = EXTERNAL`. Redacted by `redactOrderDetail()` under the same `visibility.parties` gate as the customer |
| Customer creation: autocomplete-only, no separate page | DELIVERED | `CustomerPicker` (`src/app/(app)/orders/customer-picker.tsx`): 300ms-debounced search (`searchCustomersAction`, `customers.view`), min 2 characters, three distinct terminal states — loading, genuine empty result with a "Create" button, and a failed request with "Retry" (never conflated) — and an inline `Modal` creation flow that never navigates away from the order form |
| Customer fields | DELIVERED, matches the confirmed shape | Name required, email optional — everything else (`type`, `phone`, `notes`) stays on the full `/customers/[id]` page, just not asked for from the order form. (`buyerId` was among "everything else" at the time; Customer no longer has one — see Buyer removal below) |
| Order Item redesign: growth-metric item types, order-level price | DELIVERED (D12) | See D12 below for the full record, including the design decision on where "type" lives and how it resolved the open sub-questions |
| Buyer removed entirely from Order and from the system | DELIVERED | See "Buyer removed entirely" below for the full record |
| Order source simplified to Fiverr/External | DELIVERED | See "Buyer removed entirely" below — bundled with the same migration |

Zero new permission-catalog keys except three for the Fiverr domain: `fiverr_accounts.view`,
`fiverr_accounts.manage`, `fiverr_accounts.credentials.view` (the last deliberately narrower than
`.view` — see `docs/PERMISSIONS.md` §8). The Order Item redesign added zero permission-catalog keys —
it reshapes what `orders.create`/`orders.edit` already govern, adds one nullable field
(`Service.metricType`) gated by the existing `services.create`/`services.edit`. The Buyer removal
deleted 11 keys and added 1 (`finance.revenue.manage`) — see docs/PERMISSIONS.md.

### Buyer removed entirely, and the order source simplified (answered/delivered 2026-09-28)

Verbatim: "Remove the Buyer category from order and from system its currently being used in orders,
also currently there are only two sources for order Fiverr and External and fiverr account should be
taken if source is Fiverr." Two changes, one migration:

1. **Buyer removed from Order, and from the system.** Buyer isn't only used on Orders — it also had
   buyer-specific pricing overrides (`BuyerPricing`), Buyer Payments (money received, feeding
   Finance's revenue/outstanding-balance figures), Buyer Contacts, and its own Reports page. Asked
   directly which was meant, rather than guessing at a "hard to reverse" data question: **full
   removal, including the database tables** (the alternative offered and declined: keep the feature
   removed from Orders/the UI, but leave the tables in the database, orphaned, in case the payment
   history mattered later). `Buyer`, `BuyerContact`, `BuyerPricing`, `BuyerPayment` and their pages,
   nav entries, reports, and 11 permission-catalog keys are gone. `Order.buyerId` and
   `Customer.buyerId` are gone. This is real, irreversible data loss for any buyer-payment history
   that existed — nothing in Finance's revenue/profit depended on it, since those always read
   `Order.totalAmount`/`deliveredAt` directly, never a Buyer-adjacent table.
2. **`Order.source` simplified to `FIVERR` | `EXTERNAL`,** replacing the original generic
   `DIRECT`/`WHOLESALE`/`MANUAL`/`OTHER` four-value enum. `fiverrAccountId` is now required by the
   service layer when `source = FIVERR` ("fiverr account should be taken if source is Fiverr") and
   forced to `null` — never asked for on the form — when `source = EXTERNAL`. This is a deliberate,
   confirmed exception to specification Section 22's "generic, provider-agnostic" instruction and to
   Section 23 for the `source` field specifically — the Absolute Fiverr Rule itself (Section 2: no
   Fiverr API, auth, sync, scraping, webhooks or integration of any kind) is unchanged; naming a
   value "Fiverr" is not an integration.

Implementation: migration `20260928000000_remove_buyer_and_simplify_order_source`. The generated
`OrderSource` enum cast (`source::text::"OrderSource_new"`) would have failed for any existing row
using an old label, since none of DIRECT/WHOLESALE/MANUAL/OTHER exist in the new two-value enum — 
hand-patched to a `CASE` that backfills from whether the order already had a `fiverrAccountId`
(6 existing orders, all backfilled to `EXTERNAL`, confirmed against the live database). A second
hand-added statement deletes the 11 now-dead permission rows from the live `permissions` table (not
just the code catalog), which cascade-deletes any role/user grant of them.

## Not started — preserved scope

Nothing below is started. Phases 7 to 10 are delivered (8 partially) — see their sections above.

| § | Area | Phase | Key dependencies |
| --- | --- | --- | --- |
| 78, 79, 113 | Saved filters, calendar, drag-and-drop | Optional | Specification marks these "consider" / "where it genuinely improves" |
| 38 | Supabase Realtime | Deferred | Only for the notification bell, one narrow subscription — needs a reviewed RLS policy |
| 68, 69, 72, 73 | Email/WhatsApp dispatch, Redis + BullMQ, retries | Phase 8 remainder | A Redis instance (`REDIS_URL`), provider credentials, a persistent worker host |
| 63 | Order files (Supabase Storage) | Blocked | A private bucket in the Supabase project |

---

## Open business decisions

These are **blocking for the phases that depend on them** and must be answered by the owner. They
are not being guessed at.

### Answered

**D1 — Currency (answered 2026-09-15).** USD is the base/display currency (buyers pay in USD, so
buyer credit limits, pricing tiers and order totals default to it). There is **no automatic
exchange-rate conversion** — worker payments are agreed and paid in a fixed PKR amount that does not
move with the USD/PKR rate, and expenses may be booked in either USD or PKR depending on which
currency they were actually paid in. Consequence for every money-bearing model, from Phase 2 onward:
a `Decimal(14, 2)` amount column is paired with a `currency` `CHAR(3)` (ISO 4217) column defaulting
to `"USD"`, overridable per record. Buyer, Service and buyer-pricing amounts are effectively always
`"USD"` in practice; `Order`, `Expense` (Phase 7) and `WorkerPayment` (Phase 7) allow a different
value. **Because there is no conversion rate, amounts in different currencies must never be summed
into one total** — Phase 6/7 dashboards and reports must group financial totals by `currency`, not
blend them. This updates `docs/ARCHITECTURE.md` §2.4, which previously said "single system-wide
setting."

**D3 — Pricing precedence (answered 2026-09-15, revised same day, superseded 2026-09-27/28).** No
pricing tiers exist in this system — an initial reading of Section 47's tier examples led to building
one, which the owner then explicitly removed (docs/ARCHITECTURE.md §12). The rule as it stood through
Phase 10: a `BuyerPricing` row for that buyer+service if one exists, else the `Service.basePrice`.
**Superseded:** the D12 Order Item redesign removed an item's own price entirely, so there is nothing
left for a precedence rule to resolve; `BuyerPricing` was then dropped entirely with Buyer,
post-Phase-10 (2026-09-28) — `Service.basePrice` is now purely a reference figure. Two related facts
the owner gave while
answering this, kept here because they shape Phase 4/5 rather than this decision itself: an Order
Item's "Selling price" and "Worker cost" (specification §24) are separate numbers, both snapshotted
onto the Order Item when it is created rather than derived from current rates each time; and what an
outsourced worker charges to fulfil a piece of work is not a property of the `Service` at all, and is
never modelled as a second "service catalog" — see docs/DATABASE.md's "planned decisions" for Orders.

**D10 — Duplicate daily-statistics entry for the same (user, date) (answered 2026-09-16).**
**Reject.** One row per (user, date), enforced by a database unique constraint
(`@@unique([userId, statDate])` on `DailyStat`) rather than only in application code — a second entry
for a day already recorded is refused with a clear message ("already has an entry for this date, edit
it instead"), never silently replaced or summed. This was the simplest, most defensible interim
default (matching what `docs/DATABASE.md`'s Index policy had already anticipated before this table
was built) and is corrective, not exploratory: changing it later means dropping one constraint and
adding a merge/replace rule in `src/lib/daily-stats/service.ts`, not a schema redesign.

**D2 — Rounding (answered 2026-09-17).** Half-up to 2 decimal places, applied wherever a calculation
(not a directly user-entered amount) produces more precision — `roundMoney()` in
`src/lib/finance/money.ts`, unit-tested. A user-typed amount (an expense, a payment) is taken as
entered and validated to 2 decimal places by the Zod schema; rounding only applies to values this
system computes, such as a per-currency total.

**D4 — Revenue recognition (answered 2026-09-17).** On **delivery**, not order creation and not
completion. Confirmed directly: "order revenue for me would be completed once delivered." Implemented
as `Order.deliveredAt`, stamped every time the status transitions to `DELIVERED` (including
re-delivery after a `REVISION` round-trip) — `REVENUE_RECOGNIZED_STATUSES` in
`src/lib/finance/queries.ts` reads `deliveredAt`, not the current `status`, so an order that moves on
to `COMPLETED` or back to `REVISION` afterward does not lose or shift when its revenue was first
recognised. A refunded order (see D8-adjacent note below) still shows its recognised-revenue history;
`refunded` is a separate flag the owner can factor in, not an automatic reversal.

**D5 — Worker earning recognition (answered 2026-09-17).** Recognised **per Order Item**, independent
of the order's own completion — confirmed directly: "a worker completes an order item of the order,
when he completes that it'll be counted in his revenue." An item earns its `workerCost` when it
reaches `COMPLETED`, **or** when it is `CANCELLED` with a `workerCost` the admin has manually adjusted
down to reflect partial work actually done (see the cancellation workflow below) — a cancelled item
with no work done keeps `workerCost` at 0/null and earns nothing. `EARNED_ITEM_STATUSES = [COMPLETED,
CANCELLED]` in `src/lib/finance/queries.ts`. The owner also described a "flag it and it must be
redone" case — subscribers delivered, then some drop, requiring the same worker to redo the shortfall
— which is not a payment question but a status one; see the `COMPLETED → REVISION` transition added
this phase (Requirement §41/§44 row below).

**Order cancellation with partial outsourced work (answered 2026-09-17, part of D5/D8).** Full
scenario as given: "if a customer cancels an order while its in progress by the outsourced worker,
there should be option to notify outsourced worker to stop working, he'll come and add how much work
is done... customer cancels but I'll pay the outsourced worker for what he has done... it'll be locked
there." Implemented as `cancelOrderItemWithAdjustedCost` (`src/lib/orders/service.ts`): moving an item
with an assigned outsourced worker to `CANCELLED` opens a guided dialog requiring an adjusted
`workerCost` and a note (both mandatory); it writes the new cost, an `OrderNote`, an `OrderActivity`
row, an `AuditLog` row, and a `NotificationOutbox` row (`order_item.stop_work_requested`) so the
worker is told to stop — reusing the Phase 4 outbox pattern rather than building new messaging ahead
of Phase 8. No new "partial completion" schema: the existing, already-editable `workerCost` field is
the lock the owner described.

**D6 — Buyer payment allocation (answered 2026-09-17, via AskUserQuestion; moot since 2026-09-28).**
**Admin picks per payment.** `BuyerPayment.orderId` was nullable — an admin either allocated a
payment to one specific order or left it unallocated ("on account"). No FIFO/oldest-first automatic
rule existed. **Moot:** `BuyerPayment` was removed entirely with Buyer, post-Phase-10 — nothing to
apply going forward. Kept here as historical record only.

**D7 — Credit limit enforcement (answered 2026-09-17, via AskUserQuestion; moot since 2026-09-28).**
**No enforcement at all.** `Buyer.creditLimit` was stored and shown, and nothing read it to block or
warn on order creation. **Moot:** `Buyer` was removed entirely, post-Phase-10 — nothing to apply
going forward. Kept here as historical record only.

**D8 — Corrections policy (answered 2026-09-17, via AskUserQuestion).** **Edit directly; the audit
log keeps the history.** No reversing/adjustment-entry mechanism exists for `Expense`. Because the
pre-existing `finance.expenses.*` permission catalog shape (from Phase 1) never included a delete key,
`Expense` has update but deliberately no delete path at all — a wrong expense is corrected in place.
`WorkerPayment` additionally supports hard delete (its catalog key is `.manage`, a single key covering
create/edit/delete) — a wrong payment entry is deleted and re-entered correctly. (`BuyerPayment` did
too, until it was removed with Buyer, post-Phase-10.) Either way, `AuditLog` (never editable itself)
is what preserves "what it used to say."

**Worker payments are a lump sum, not itemized (answered 2026-09-17; replaced 2026-12-28, see the last entry: payments now record which tasks they paid).** Confirmed directly: "for
worker payments its: lump-sum a worker periodically for everything they've completed since last
payment." `WorkerPayment` has no order/order-item foreign key at all — it is a single amount+date+
note against a worker or outsourced worker. "What's earned" (for comparison against what's been paid)
is derived separately, from `OrderItem.workerCost` per D5 above, never stored redundantly on the
payment itself.

**Expense attribution vs. revenue reporting (answered 2026-09-17).** Confirmed directly: "expenses for
an order would be tied to the order, but when calculating revenue the expenses should be kept
separate, so that I know myself what we earned and what was the expenses." `Expense.orderId` is
nullable and, when set, that order's Financials section shows the expense in its own row — Revenue,
Worker Cost and Expenses are three separate lines, never netted into one blended "revenue" figure
automatically. The owner also confirmed a custom (non-order-attributed) expense must remain possible,
and that an order-completed-by-outsourced-worker item is the main case that generates an expense (an
internal worker's completed item does not, since internal staff cost is not tracked per item).

**D12 — Order Item redesign (owner-directed, confirmed directly 2026-09-27 across two messages, then
built on a third, "do the order item redesign," without re-asking).** Verbatim: "The order items
should be clean and simple like in youtube category there would be 3 things, views, subscribers,
watch hours each item would be of one type, if subscribers it would take the channel link, number of
subscribers required, current subscribers, and a note, order price should be taken for the whole
order not for each item." Three sub-questions were open after the first two messages; here is how
each resolved, and why:

- **Where does "type" live?** On the **Service**, not as a second field directly on the Order Item.
  `Service.metricType` (`VIEWS`/`SUBSCRIBERS`/`WATCH_HOURS`, nullable) is tagged once per service — the
  natural reading of "like in youtube category there would be 3 things": a "YouTube" `Category`
  holding three `Service` rows, each tagged with its metric. An Order Item against a tagged service
  automatically gets `channelLink`/`targetCount`/`currentCount` with the matching labels; a non-tagged
  service's items get none of them. This avoids a second, disconnected "item type" enum that would
  duplicate the catalog, and needed no guessing about "shared vs. distinct field shape" — the shape
  (link + target + current + note) is the same for all three, only the label text differs
  (`src/lib/services/metric-type.ts`).
- **Does `workerCost` stay per-item?** Yes, unchanged. Only the client-facing price moved — what a
  specific worker is paid for a specific piece of work was never in question.
- **Do buyer-specific pricing overrides (D3) still apply?** The question dissolved rather than needing
  an answer: `BuyerPricing` and `Service.basePrice` have nothing to feed any more, because an Order
  Item has no price field left to prefill. Both tables are untouched and still exist as reference
  figures (e.g. on a Buyer's or Service's own page); they are simply no longer consulted when adding
  an item to an order.

Implementation: `OrderItem.sellingPrice`/`sellingPriceCurrency` dropped entirely (a hard removal, the
same precedent as the pricing-tier table drop in Phase 3 — not deprecated-in-place, since two
competing sources of an order's money would be a defect, not a feature). `OrderItem` gained
`channelLink` (text, http(s)-only, validated with `safeExternalHref`), `targetCount` and
`currentCount` (both integer; `channelLink`+`targetCount` required by the service layer whenever the
chosen service has a `metricType`, `currentCount` optional and defaults to 0 — not always known at
creation). `description` continues to serve as the item's "note," unchanged. `Order.totalAmount`
changed from service-layer-maintained (summed from items on every item change) to directly editable —
optional at creation, the same looseness as the deadline before Process Order. Finance
(`src/lib/finance/queries.ts`) needed **zero changes**: it already read `Order.totalAmount` for
revenue, never an item's price. The Sales report's "Top services" table changed from ranking by
revenue to ranking by item count, since an order's single price can no longer be split across its
items/services without fabricating a figure.

### Still open

| # | Decision | Blocks | Why it cannot be inferred |
| --- | --- | --- | --- |
| D9 | Business timezone, and whether one is enough | Phase 4, 6 | "Due today" and daily statistics dates depend on it. **Currently: hard-coded UTC** in `src/lib/orders/date-ranges.ts`, matching docs/ARCHITECTURE.md §10's documented default — no Settings UI exists yet to make it configurable |
| D11 | Which item statuses are required for an order to be completable | Phase 4 | §41 says "all required items" without defining required. **Currently implemented default: every non-cancelled item**, per `allRequiredItemsComplete()` in `src/lib/orders/state-machine.ts` — changing the answer means changing one function |

---

## Verification log

Run on 2026-09-11 against the live Supabase project (`ap-northeast-2`), Node 22.23.2.

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 41 tests, 5 files |
| `next build` | PASS | 11 routes; all authenticated routes server-rendered on demand |
| `playwright test` | PASS | **17 passed**, 1 explicitly skipped (Section 124 workflow, not yet implementable) |
| `prisma validate` | PASS | Multi-file schema folder valid |
| `prisma migrate deploy` | PASS | 3 migrations applied |
| `prisma migrate status` | PASS | No drift |
| `pnpm db:seed` | PASS | 84 permissions, 3 roles, first Super Admin provisioned |
| `pnpm db:create-user` | PASS | Second (Worker) user provisioned |
| RLS deny — `anon` key | PASS | `42501` on all 8 public tables, 0 rows |
| RLS deny — publishable key | PASS | `42501` on all 8 public tables, 0 rows |
| `anon`/`authenticated` table grants | PASS | 0 remaining after the hardening migration |
| Secret key bypass | PASS | Reads as expected — it is the admin key |
| Sign-in / sign-out / bad password | PASS | E2E against real Supabase Auth |
| Write path (role assign/remove) | PASS | E2E; interactive transaction + audit row verified in the database |
| Direct DENY apply/clear | PASS | E2E; override beats the role grant, then falls back on clear |
| Self-modification refused | PASS | E2E; own profile offers no override controls |

### Issues found and fixed during this verification

| # | Issue | Severity | Resolution |
| --- | --- | --- | --- |
| 1 | `_prisma_migrations` was readable **and deletable** with only the anon key (verified: `DELETE` returned HTTP 204). Prisma creates it in `public`, where Supabase auto-grants to `anon`; the first RLS migration only covered declared tables | **High** | `20260910123000_harden_public_schema`: sweeps the whole schema, enables RLS on every table, revokes from `anon`/`authenticated`, and revokes the DEFAULT PRIVILEGES so future tables are not auto-granted. Re-verified: `42501` |
| 2 | Every write failed on a cold connection with "Unable to start a transaction in the given time". Prisma's default `maxWait` is 2000 ms; the first query to this region takes ~2019 ms. Reads worked, so it presented as a confusing partial failure | **High** | `transactionOptions: { maxWait: 10s, timeout: 20s }` on the client, with the measurement recorded in a comment |
| 3 | `/settings/users` navigated in a permanent 300 ms loop: the search effect depended on the `searchParams` **object**, which `router.replace` recreates. It also swallowed clicks on links in the list | **Medium** | Depend on the query **string**, plus a guard that never navigates to the current URL |
| 4 | `@supabase/supabase-js` v2.116 throws on client construction under Node 20 (no global `WebSocket`), breaking the seed **and** sign-in | **High** | Node pinned to 22 via `.nvmrc` and `engines`; the library itself deprecates Node 20 |

---

## Verification log — 2026-09-15 (Phase 1 remainder: role CRUD, invite UI, password reset)

Run on this machine (moved from the original development machine; `SETUP_LOG.md` records that move),
against the same live Supabase project (`ap-northeast-2`), Node 22.23.2.

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 47 tests, 6 files (+6 for `slugify`, pure-function coverage for role creation) |
| `next build` | PASS | 15 routes now (was 11): adds `/forgot-password`, `/auth/callback`, `/auth/reset-password`, `/settings/users/new` |
| `playwright test` (full suite) | 16 passed, 2 failed, 3 skipped | The 2 failures are **pre-existing and unrelated**: `lists users from the database` and `signs out and can no longer reach a protected page` both match the signed-in user's display name against `email.split("@")[0]`, which breaks specifically for the current seed data (the seeded admin's display name has a space that its email local part does not, so a substring match fails). This mismatch was introduced when the admin credentials were changed on 2026-09-12 (`SETUP_LOG.md`), before this session, and is orthogonal to the new work below. Not fixed here — out of scope for the Phase 1 remainder task |
| Role create → rename → duplicate → delete | PASS | E2E against the live project; cleans up everything it creates |
| Invite-a-user form: renders, permission-gated, submit disabled until valid | PASS | E2E. Submission itself (which sends a real Supabase invite email) was deliberately **not** exercised — see the §4 note above |
| `/auth/callback` with no `token_hash`/`type` | PASS | Redirects to `/login?error=link-expired`, verified with `curl` |
| `/forgot-password`, `/auth/reset-password` (no session) | PASS | Render correctly; reset-password shows the "expired or already used" state with no session, verified with `curl` |
| Protected routes still redirect anonymous visitors | PASS | Including the new `/settings/users/new` |

---

## Verification log — 2026-09-15 (Phase 2: Buyers, Customers, pricing tiers)

Same session, same live Supabase project, continuing directly after the run above.

**Superseded same day:** the pricing-tier rows below describe a feature that was removed a few hours
later, in the Phase 3 session recorded further down. Kept as a historical record of what actually ran
at the time, not as a claim that pricing tiers exist in the current system — they do not.

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 47 tests, 6 files (unchanged — no new pure logic needed unit coverage beyond what Phase 1 remainder added) |
| `prisma migrate deploy` | PASS | 2 new migrations: `20260915223956_add_crm_buyers_customers`, `20260915224500_enable_rls_crm` |
| `pnpm db:seed` | PASS | 6 starting pricing tiers seeded (idempotent upsert by slug); permissions/roles/admin unaffected |
| RLS deny — `anon` key | PASS | `42501` on `pricing_tiers`, `buyers`, `buyer_contacts`, `customers` — the four new tables |
| `next build` | PASS | 22 routes now (was 15): adds `/buyers`, `/buyers/new`, `/buyers/[id]`, `/buyers/pricing-tiers`, `/customers`, `/customers/new`, `/customers/[id]`, `/contacts` |
| `playwright test` (full suite, single clean run) | 25 passed, 2 failed, 3 skipped | The 2 failures are the **same pre-existing, unrelated** display-name/email mismatch documented in the 2026-09-15 Phase 1 remainder log above — not touched by Phase 2. All 3 new CRM tests pass |
| Buyer: create → edit → assign pricing tier → add contact → deactivate → reactivate → delete-refused-with-contact → remove contact → delete | PASS | E2E against the live project; cleans up everything it creates |
| Customer: create → edit → delete | PASS | E2E |
| Pricing tier: create → rename → delete | PASS | E2E |

### A dev-session trap, not a code bug, that cost real debugging time

The first attempt at the CRM E2E tests failed everywhere with `Cannot read properties of undefined
(reading 'create')`. Cause: `src/lib/db/prisma.ts` caches its `PrismaClient` singleton on
`globalThis` so Turbopack hot reload does not exhaust the connection pool — but the `next dev`
process that had been running since the Phase 1 remainder work was started **before** the CRM
migration and `prisma generate` ran, so its cached client had no `buyer`/`customer`/`pricingTier`
delegates at all. Restarting `next dev` (not just saving a file) fixed it immediately. Now recorded
in `docs/DEVELOPMENT.md`'s Gotchas so it is not rediscovered.

A second round of flakiness (`getByLabel` matching a field inside an already-closed `<dialog>`) was
a genuine E2E test-authoring bug, not an app bug: this codebase's dialogs render their form content
unconditionally and rely on the browser's native `dialog:not([open]) { display: none }` to hide it,
but Playwright's `getByLabel` does not filter by CSS visibility, so a same-page dialog that was never
opened yet still counted toward locator ambiguity. Fixed in `tests/e2e/crm.spec.ts` by scoping to
`dialog[open]` (matches only the currently-shown dialog) instead of `dialog`, and by using an
element id instead of a label for one field that sits outside any dialog.

---

## Verification log — 2026-09-15 (Phase 3: Categories, Services; pricing-tier removal)

Same session, same live Supabase project, continuing directly after the Phase 2 run above. This is
also where the pricing-tier removal (D3's actual answer) was carried out and verified.

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 47 tests, 6 files (unchanged) |
| `prisma migrate deploy` | PASS | 2 new migrations: `20260915234500_remove_pricing_tiers_add_catalog` (drops `pricing_tiers` and `buyers.pricing_tier_id`; adds `categories`, `services`, `buyer_pricing`), `20260915234600_enable_rls_catalog` |
| RLS deny — `anon` key | PASS | `42501` on `categories`, `services`, `buyer_pricing`; `pricing_tiers` confirmed gone entirely (`PGRST205`, not `42501` — a dropped table, not a denied one) |
| `next build` | PASS | 24 routes now (was 22 at the peak with pricing-tiers; net +2 after removing `/buyers/pricing-tiers` and adding `/categories`, `/services`, `/services/new`, `/services/[id]`) |
| `playwright test` (full suite, single clean run) | 29 passed, 2 failed, 3 skipped | The 2 failures are the **same pre-existing, unrelated** display-name/email mismatch documented above — not touched by Phase 3. All new Catalog and (corrected) CRM tests pass |
| Category: create → rename → delete | PASS | E2E |
| Service: create under a category → edit → deactivate → reactivate → delete | PASS | E2E |
| Buyer-specific price override: set → clear | PASS | E2E, using a throwaway category/service/buyer, all cleaned up |
| Buyer: create → edit → manage a contact → deactivate → reactivate → delete-refused-with-contact → remove contact → delete (tier-assignment step removed) | PASS | E2E |

No leftover `E2E Test *` rows were found in `buyers`, `customers`, `categories`, `services` or `roles`
after this session — checked directly against the live database.

---

## Verification log — 2026-09-16 (Phases 4, 5, 6: Orders; Worker Dashboard/Actions/Profile; Daily Statistics)

Same live Supabase project (`ap-northeast-2`), Node 22 for the app and tooling (Node 20 was used for
one seed re-run mid-session — the seed's permission-catalog sync step works on Node 20, but its
Supabase-Admin-API-based user-provisioning step does not; see docs/DEVELOPMENT.md). This entry
consolidates all three phases because their final full-suite verification ran together; Phase 4's own
entry was not written at the time it shipped — this closes that gap.

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 78 tests, 10 files (+13 order-state-machine, +8 url-normalize, +4 order-date-ranges, +6 daily-stats-date-ranges since Phase 3) |
| `next build` | PASS | 33 routes (was 24 at the Phase 3 peak): Orders (`/orders`, `/orders/new`, `/orders/[id]`), Outsourced Workers (3 routes), Workers (2 routes), Daily Statistics (`/daily-stats`, `/daily-stats/export`) |
| `prisma migrate deploy` | PASS | 12 migrations, no drift. Includes a self-inflicted-and-fixed regression: Phase 6's own migration silently dropped Phase 4's hand-added `pg_trgm` index on `order_item_links.normalized_url` (Prisma cannot represent it in the schema DSL); a follow-up migration restored it. See docs/DEVELOPMENT.md's Gotchas — this will recur on every future migration unless checked for |
| RLS deny — anon/publishable key | PASS | `42501` on all 22 tables, including the 7 Phase 4 Orders tables and the 1 Phase 6 `daily_stats` table |
| `playwright test` (full suite, single clean run) | 41 passed, 2 failed, 1 skipped | The 2 failures are the **same pre-existing, unrelated** display-name/email mismatch documented in the 2026-09-15 log — not touched by any of these three phases. Every Phase 4/5/6 test passes |
| Orders: create category/service/outsourced worker → create order → add item → assign → link → process → item and order through their full status lifecycle → add note | PASS | E2E, `orders.spec.ts`; cleans up via `scripts/e2e-cleanup-orders.ts` in `afterEach` (own subprocess — Playwright loads specs as ESM and cannot resolve the generated Prisma client's CommonJS `exports` in-process) |
| Worker Dashboard: "Your work" section renders for any `orders.view` holder | PASS | E2E, `workers.spec.ts` |
| Workers roster + profile: list, open a profile, Profile/Work/Not-available-yet sections render | PASS | E2E |
| Daily Statistics: add → edit → delete a single entry | PASS | E2E, `daily-stats.spec.ts`; deleted via the UI's own Delete button, no database cleanup script needed (unlike Orders) |
| Daily Statistics: overview charts + export link render | PASS | E2E |
| Daily Statistics: bulk-enter one user's row, copy it to the next day, delete both | PASS | E2E — this test caught a real bug (bulk entry was submitting every active user's untouched zero-value row, not just the edited one), fixed before this run |

### Two bugs found by E2E testing, not by review, during Phase 6

1. **Bulk entry saved a row for every active user, not just the ones an admin actually edited.**
   `BulkEntryForm` initialized every user's row to `{orders:0, completed:0, ...}` and "Save all"
   submitted all of them unconditionally — filling in one user's numbers created silent zero-value
   entries for everyone else. Fixed by tracking which rows were actually touched (or already had a
   saved entry) and submitting only those.
2. **The Daily Statistics charts showed the wrong calendar day** in any non-UTC browser timezone —
   `Intl.DateTimeFormat` does not default to UTC, and one formatter was missing `timeZone: "UTC"`
   while every other date formatter in the codebase already had it. Caught by an E2E screenshot
   showing "15 Sept" for an entry made on the 16th.

### A performance fix made during this session, not tied to one phase

A reported "every page switch takes 4-5 seconds" was traced to `src/proxy.ts` calling
`auth.getUser()` — a real network round trip to Supabase Auth — on every navigation and every Server
Action, in addition to the identical, necessary call every page already makes via
`getCurrentActor()`. The proxy is documented as NOT the authorization boundary, so this second call
added no security and cost a full round trip every time. Switched to `auth.getSession()` (local,
no network call). Measured: `proxy.ts`'s own timing dropped from 300-5000ms to a consistent 4-9ms.
Remaining per-navigation latency (2.5-6.5s observed this session) is real network round-trip time to
the Supabase project's `ap-northeast-2` region, already documented as a known characteristic since
Phase 1 (`src/lib/db/prisma.ts`'s `transactionOptions` comment) — not something addressable in
application code.

---

## Verification log — 2026-09-17 (Phase 7: Finance)

Same live Supabase project (`ap-northeast-2`). Node 22 for the app/tooling; one seed re-run used Node
20 mid-session (its permission-catalog sync step works there — see docs/DEVELOPMENT.md's new gotcha
on seed ordering).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | Clean, strict mode |
| `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 86 tests, 11 files (+7 `finance-money.test.ts`, +1 `order-state-machine.test.ts` COMPLETED→REVISION case, since Phase 6) |
| `next build` | PASS | 40 routes (was 33 at the Phase 6 peak): adds `/finance`, `/finance/expenses`, `/finance/buyer-payments`, `/finance/worker-payments`, `/finance/revenue`, `/finance/profit` |
| `prisma migrate deploy` | PASS | 14 migrations, no drift. `20260917170005_add_finance`'s generated SQL again proposed dropping the hand-added `pg_trgm` trigram index (same standing hazard as Phase 6) — caught with `--create-only` before applying, hand-edited out, verified surviving afterward with a raw SQL query against `pg_indexes` |
| RLS deny — anon key | PASS | `42501` via direct PostgREST curl on all four new tables (`expense_categories`, `expenses`, `buyer_payments`, `worker_payments`); 26 tables total now covered |
| `pnpm db:seed` | PASS (after a fix) | First attempt: `seedExpenseCategories()` never ran because it sat behind the Node-20-fragile `seedSuperAdminUser()` in `main()`, which threw first. Fixed by reordering and wrapping the admin step in try/catch; re-ran clean: "expense categories: 6 seeded (idempotent)" |
| `playwright test tests/e2e/finance.spec.ts` (isolated, single run) | 7 passed | Overview; expense add+edit (no delete — D8); category add+deactivate; buyer payment add+delete (creates its own throwaway buyer); worker payment add+delete; refund toggle; the full cancel-with-adjustment integration test (workerCost 3500→1750 PKR, note required, worker's Earnings shows 1750.00 PKR twice and 3500.00 PKR zero times) |
| `playwright test` (full suite, single run) | 44 passed, 4 failed, 3 skipped | 2 failures are the **same pre-existing, unrelated** display-name/email mismatch documented since 2026-09-15. The other 2 (`role CRUD`, `buyer-pricing override`) are **not** pre-existing but are **not a Phase 7 regression either** — Phase 7 touched neither roles nor catalog/pricing code, and both passed cleanly in an immediate isolated re-run. Traced to live-DB/dev-server contention: server action logs during this run showed individual server actions taking 2-6s and one GET taking 11.3s under sustained sequential load, consistent with this project's already-documented `ap-northeast-2` round-trip characteristics — not a logic defect |
| `playwright test -g "role CRUD\|buyer-pricing override"` (isolated re-run) | 2 passed | Confirms the two non-pre-existing full-suite failures above were transient contention, not a regression |
| E2E cleanup sweep | PASS | Swept and removed leftover `E2E Test *`-prefixed rows across `expenses`, `expense_categories`, `categories`, `roles` left behind by this session's repeated full-suite runs; `orders`, `buyer_payments`, `worker_payments`, `buyers`, `outsourced_workers`, `services` all already self-cleaned |

### A test-authoring bug found by running the finance suite together, not individually

`finance.spec.ts`'s "add and edit an expense" test asserted a generic `"(edited, safe to ignore)"`
row-text filter. Individually this always passed; running the full 7-test file together (or across
repeated sessions) surfaced 2 matching rows, because `Expense` has no delete path by design (D8) — a
previous run's edited row persists forever and collides with the current run's generic filter. Fixed
by scoping the filter to the run's own unique (timestamp-based) description. General lesson recorded
in `docs/DEVELOPMENT.md`: any E2E assertion on an entity with no delete/cleanup path must scope to
that run's own unique data, not a literal suffix every run produces identically.

### Why the full E2E suite took ~16 minutes this session

Every server action and page load in this session's logs ran 2-6 seconds (one GET took 11.3s) against
the live `ap-northeast-2` project — consistent with, not a regression from, the round-trip latency
this codebase has documented as a known characteristic since Phase 1
(`src/lib/db/prisma.ts`'s `transactionOptions` comment) and re-measured in the Phase 6 log above. 51
declared E2E tests run serially (one Playwright worker, by design — no test database to safely
parallelize against) at these latencies took roughly 16 minutes end to end; the scattered,
non-reproducible full-suite failures documented above are a symptom of that sustained load, not of
any code in this phase.

---

## Verification log — 2026-09-18 (Phase 8: Notifications, partial)

Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` / `eslint` | PASS | Clean, 0 errors, 0 warnings |
| `vitest run` | PASS | 94 tests, 12 files (+8 `notification-events.test.ts`: §74 defaults match the spec example, unknown placeholder rejected, declared-but-unused variable rejected, render throws on a missing value) |
| `next build` | PASS | 44 routes (was 40): adds `/notifications`, `/communication`, `/communication/templates`, `/communication/message-logs` |
| `prisma migrate deploy` | PASS | 16 migrations, no drift. `20260918141857_add_messaging` needed two hand-edits: the standing `DROP INDEX` on the trigram index (verified surviving afterward), and a `DROP COLUMN`/`ADD COLUMN NOT NULL` that would have destroyed the 29 existing `notification_outbox` rows (rewritten as add-column, `UPDATE ... CASE`, drop, rename; verified 22 `ORDER_PROCESSED` + 7 `ORDER_ITEM_STOP_WORK_REQUESTED`) |
| RLS deny, anon/publishable key | PASS | `42501` on all four new tables; 30 tables covered |
| `playwright test tests/e2e/notifications.spec.ts` (x2, back to back) | 6 passed each | Notification centre + preferences render; preference toggle survives reload and is restored; template create, edit, deactivate, delete; unknown placeholder rejected; a self-assigned order item produces "Assigned to order #N" and "Order #N started" notifications, then "Mark all read" clears them. The second consecutive run proves idempotency |
| `playwright test` (full suite) | 52 passed, 2 failed, 3 skipped | The 2 failures are the same pre-existing display-name/email seed mismatch documented since 2026-09-15 |
| First full-suite attempt | 39 passed, 15 failed | **Not a code result.** The machine slept while waiting on a usage limit: `net::ERR_NETWORK_IO_SUSPENDED` and a database transaction reporting 103,437 ms elapsed. Re-run under `caffeinate` gave the 52-passed result above |

Not verified (blocked, see docs/NOTIFICATIONS.md §7): any actual email/WhatsApp dispatch, retries, and
`MessageLog` rows being written — no queue or provider exists.

A design correction found while writing the E2E test: templates were first built deactivate-only (copying
`ExpenseCategory`), which would have made every second E2E run collide on the `(event, channel)` unique
constraint. Nothing depends on a template surviving, so hard delete was added instead.

---

## Verification log — 2026-09-19 (Phase 9: Reports and Global search)

Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` / `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 101 tests, 14 files (+`report-range.test.ts`, +`search-term.test.ts`; the navigation "not built yet" test now uses Email/WhatsApp compose, since Reports is built) |
| `next build` | PASS | 52 routes: adds `/reports` and its six reports, and `/search` |
| `prisma migrate deploy` | PASS | 17 migrations. `20260918230633` generated **no `DROP INDEX`** — the trigram indexes are now declared in the schema. Hand-added only a backfill of `order_items.finished_at` |
| Trigram indexes | PASS | 18 present; `EXPLAIN` with sequential scans disabled shows a `Bitmap Index Scan` on the right index for `buyers.name`, `customers.email`, `users.full_name`, `orders.external_reference`, `order_item_links.normalized_url` |
| Report queries against known data | PASS, 23/23 | A throwaway dataset with hand-computed answers (5 orders in 2 currencies incl. one refunded and one overdue, internal and outsourced items, expenses, payments): sales totals and top buyers/services, delivered count, on-time 50%, average 27 h, worker completed/open/overdue and earned/paid/outstanding, money hidden without permission, buyer and customer figures, profit netting only on a single-currency day, money-movement totals. All matched; data removed afterward (order count back to 12) |
| Global search against known data | PASS | Buyers by name; order by external reference, case-insensitive; outsourced worker by phone fragment; nothing for an actor with no permissions; a bare `%` matches nothing; a 1-character term refused |
| `playwright test tests/e2e/reports-search.spec.ts` | 4 passed | All seven report pages render; an oversized range is clamped with a notice; Ctrl+K finds and opens a worker; typing "growth" sends exactly one request and the repeat is served from cache |
| `playwright test` (full suite) | 56 passed, 2 failed, 3 skipped | The 2 failures are the same pre-existing display-name/email seed mismatch documented since 2026-09-15. Run under `caffeinate` after the Phase 8 run was interrupted by the machine sleeping |

Bugs found by testing this phase, not by review: pressing Ctrl+K while the search dialog was open threw
(`showModal()` on an open dialog); and the first test-data check showed the report SQL had never returned
a row, because the database held no delivered orders, items or expenses — which is why the
known-answer dataset above was built rather than trusting "the page renders".

---

## Verification log — 2026-09-21 (Phase 10: security-first final gate)

Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` / `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 211 tests, 18 files (+`redirect`, `order-visibility`, `cookie-options`, `api-doc` incl. one test per Server Action, link-scheme cases in `url-normalize`) |
| `next build` | PASS | |
| `prisma migrate deploy` | PASS | 18 migrations, no drift (`migrate diff` empty). `20260919120000_harden_api_surface`: `pg_trgm` moved to the `extensions` schema (verified first inside a rolled-back transaction that `ILIKE` still plans and still uses the trigram index), and future functions no longer auto-granted to the API roles |
| `pnpm security:audit` (live project, public key only) | 20 passed, 1 warning, **1 failed** | The failure is Supabase's **open self-signup being enabled** — a dashboard setting no code can change (docs/SECURITY.md §5). Warning: Supabase-internal default privileges |
| `pnpm security:secrets` | PASS | 13 secret values checked against 45 browser-bundle files, 285 committable files and 2 commits of history: none found. (First run found `SETUP_LOG.md` unignored and a real admin email in docs — fixed) |
| `pnpm audit --prod` | PASS | No known vulnerabilities (3 fixed with overrides) |
| `playwright` — worker boundaries, as a real Worker-role user | 10 passed | Throwaway account created and deleted by `scripts/e2e-worker-fixture.ts`; it caught findings 1, 2 and 5 |
| `playwright` — accessibility (axe, WCAG 2.0/2.1 A+AA) | 3 passed | Login, 33 pages, and the opened dialogs |
| `playwright` — headers and cookie flags on a real session | 2 passed | |
| `playwright` (full suite, 76 tests, worker fixture on) | 70 passed, 3 failed, 3 skipped | 2 failures are the pre-existing display-name/email seed mismatch (documented since 2026-09-15). The 3rd was **not a code regression**: the admin account had "Order assigned via In-app" switched off in its own saved preferences, which the app correctly honoured; the test assumed the default. It now sets what it needs and restores it (6/6 pass) |

**Bugs and gaps found by testing this phase, not by review:** the boundary tests exposed that
`workers.view` gated outsourced-worker pages and search (finding 5); the first version of the axe scan
caught contrast on every page; the popover ARIA role was found only when the scan was extended to opened
dialogs; and the secret scan found the unignored `SETUP_LOG.md`.

**Not verified:** keyboard-only and screen-reader use (automated axe finds only part of the problems);
Storage and the email/WhatsApp queue (not built); production behaviour of HSTS/`Secure` cookies (they are
production-only and were checked only by unit test, not on a deployed HTTPS site).

---

## Verification log — 2026-09-27 (Post-Phase-10: Fiverr accounts, gigs, Customer autocomplete)

Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | 0 errors |
| `eslint` (touched files) | PASS | 0 errors after fixing one `react/no-unescaped-entities` |
| `vitest run` | PASS | 228 tests, 19 files (+`secret-box` — 7 new; `order-visibility` and `api-doc` extended for `fiverrAccount` and the 10 new actions) |
| `next build` | PASS | 4 new routes built: `/fiverr-accounts`, `/fiverr-accounts/new`, `/fiverr-accounts/[id]`, `/fiverr-accounts/gigs` |
| `prisma migrate` | PASS, no drift | 2 new migrations against the live project: `20260927120000_add_fiverr_accounts_and_gigs`, `20260927120500_enable_rls_fiverr`. Generated via `prisma migrate diff --from-config-datasource` rather than `migrate dev`, because the shadow database has no `extensions` schema (Supabase-only, see docs/DATABASE.md) — applied with `prisma db execute`, then tracked with `migrate resolve --applied`, execute-before-mark both times |
| RLS on the 3 new tables | PASS | anon key → `42501` on all three (curl against PostgREST) |
| Trigram index used | PASS | `EXPLAIN` inside a rolled-back transaction with `enable_seqscan = off` confirms `fiverr_accounts_name_trgm_idx` plans for an `ILIKE` search |
| `pnpm db:seed` | PASS (permissions/roles) | 88 permissions in database; Super Admin 88, Admin 83, Worker 9. (Super Admin **user** provisioning failed on Node 20 — a pre-existing, unrelated sandbox limitation: `@supabase/realtime-js` needs Node 22's native WebSocket — not caused by this work and not fixed here) |

**Not verified (needs a person, or was outside this session's tooling):** manually creating a Fiverr
account with a real PayPal password and confirming the "Show current password" reveal end-to-end in a
browser; the gig stats chart rendering with two lines against real entered data; the order form's
Fiverr-account field actually appearing/disappearing as Source is changed, in a browser rather than by
code reading. `docs/API.md`'s action count and the permission catalog's key/module counts were
recomputed and corrected while documenting this (88 keys / 16 modules, 84 actions / 12 files), not just
carried over.

---

## Verification log — 2026-09-27 (Order Item redesign, D12)

Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | 0 errors |
| `eslint .` | PASS | 0 errors, whole project |
| `vitest run` | PASS | 228 tests, 19 files (`order-visibility` updated for the removed item price) |
| `next build` | PASS | All 58 routes build; no route shape changed |
| Migration | **APPLIED by the owner, 2026-09-27** | `20260927190000_order_item_redesign/migration.sql`: adds `ServiceMetricType` enum + `services.metric_type`; drops `order_items.selling_price`/`selling_price_currency` and adds `channel_link`/`target_count`/`current_count`. Generated the established way (`prisma migrate diff --from-config-datasource`, reviewed before use). Running it against the live database was refused by the sandbox's own auto-mode classifier as a production-deploy action; the owner ran it themselves (`prisma db execute` then `prisma migrate resolve --applied`). `prisma migrate status` now reports "Database schema is up to date!" and a direct `information_schema.columns` check confirms `selling_price`/`selling_price_currency` are gone from `order_items` and `channel_link`/`target_count`/`current_count`/`metric_type` are present |

Everything (schema, service/action/query layers, both order forms, the Order Item dialog, Services'
new Metric type field, the Sales report's revised Top Services table) is now built, typechecked,
linted, unit-tested, AND confirmed against the live database schema.

**Not verified (needs a browser, or real data):** the Order Item dialog's conditional fields actually
rendering correctly against a real metric-tagged service; the Sales report's revised Top Services
table against real order/item data; whether any pre-existing `order_items` row had a non-zero
`selling_price` that is now gone (the migration drop is irreversible — if that data mattered, it is
only recoverable from a backup taken before 2026-09-27).

---

## Verification log — 2026-09-28 (Buyer removal, OrderSource simplification)

Owner's verbatim request: "Remove the Buyer category from order and from system its currently being
used in orders, also currently there are only two sources for order Fiverr and External and fiverr
account should be taken if source is Fiverr." Full record under "Buyer removed entirely, and the order
source simplified" in the Post-Phase-10 section above. Same live Supabase project (`ap-northeast-2`).

| Check | Result | Detail |
| --- | --- | --- |
| `tsc --noEmit` | PASS | 0 errors, after fixing every touchpoint the removal surfaced (Buyer/BuyerContact/BuyerPricing/BuyerPayment types and imports gone system-wide) |
| `eslint .` | PASS | 0 errors, whole project |
| `vitest run` | PASS | 215 tests (down from 228: Buyer CRUD, buyer-pricing-override and buyer-payment e2e specs removed; `order-visibility`/`permission-catalog` unit tests updated) |
| `next build` | PASS | All Buyer routes (`/buyers`, `/buyers/[id]`, `/buyers/new`, `/buyers/pricing-tiers`, `/contacts`, `/finance/buyer-payments`, `/reports/buyers`) gone; no other route shape changed |
| Migration | **APPLIED, 2026-09-28** | `20260928000000_remove_buyer_and_simplify_order_source/migration.sql`. Drops `buyers`, `buyer_contacts`, `buyer_pricing`, `buyer_payments` and `orders.buyer_id`/`customers.buyer_id`; narrows `OrderSource` from `{DIRECT, WHOLESALE, MANUAL, OTHER}` to `{FIVERR, EXTERNAL}`. Generated with `prisma migrate diff --from-config-datasource --to-schema prisma/schema --script`, then hand-patched: the auto-generated enum swap tried `"source"::text::"OrderSource_new"`, which would throw on every pre-existing row (none of the old labels exist in the new enum) — replaced with a `CASE` deriving the value from `fiverr_account_id IS NOT NULL` instead of casting the old text. Also hand-added an 11-row `DELETE FROM "permissions"` for the removed `buyers.*`/`finance.buyer_payments.*`/`reports.buyers` keys, since `migrate diff` only diffs schema, not data, and the seed script never deletes. Applied with `prisma db execute --file`, confirmed against `information_schema` with a throwaway verification script, then marked with `prisma migrate resolve --applied` (in that order — execute before mark). `prisma migrate status`: 22 migrations, up to date |
| Backfill result | CONFIRMED | All 6 pre-existing orders defaulted to `EXTERNAL` (none had a Fiverr account linked at the time) |
| `pnpm db:seed` | PASS | 78 permissions (was 88; net -10 keys, -1 module: `buyers` module removed, `finance.revenue.manage` added). Super Admin 78, Admin 73, Worker 9 |
| `pnpm security:audit` | PASS (with pre-existing exceptions) | 20 checks passed; 1 pre-existing warning and 1 pre-existing failure (open self-signup) unrelated to this change; RLS confirmed enabled on all 29 remaining tables (`buyers`/`buyer_contacts`/`buyer_pricing`/`buyer_payments` no longer exist to check) |

**Irreversible:** any Buyer, BuyerContact, BuyerPricing or BuyerPayment row that existed before this
migration is permanently gone — there was no soft-delete or archive step, per the owner's own explicit
choice of "full removal, including the database tables" over the alternative of leaving the tables
orphaned. This was confirmed with the owner before the migration ran, not assumed.

**Not verified (needs a browser):** the Order create/edit forms' conditional Fiverr-account field and
its disabled-submit guard actually rendering and blocking correctly against a live session; the Gigs
page percentage-change indicators and the Add Log dropdown against real multi-day data.

**Follow-on cleanup found during the documentation pass:** `TEMPLATE_VARIABLES`
(`src/lib/notifications/events.ts`, specification §70's closed variable set) still listed
`{{buyer_name}}` — a dangling reference with nothing left to supply it, since nothing renders a
template in production yet (§7) but a future one legitimately could have declared it required and
then thrown forever. Removed, along with the one e2e test (`notifications.spec.ts`) that used it in
a sample template body. Re-verified after: `tsc` clean, `eslint` clean, `vitest run` 215/215, `next
build` clean (51 routes, unchanged shape).

## Grow Xeno branding and invoice generator (2026-10-28, owner-directed)

Owner request: use the logo and images in `/Archive` across the app and in the browser title bar;
add a dashboard page to create an invoice (enter items, download it) with no tracking and no
database.

**Implemented:**
- Browser tab: `src/app/icon.svg` (GX logo on white tile) and `src/app/apple-icon.png`; title
  template is now `"%s · Grow Xeno"` (default `"Grow Xeno · Business Manager"`).
- Web-ready brand files are in `public/brand/` and generated from `/Archive`: `gx-symbol.svg`,
  `gx-app-icon.svg` and `grow-xeno-wordmark.png` (trimmed transparent wordmark).
  The shared component is `src/components/brand/brand-logo.tsx`.
- Logo placement: sidebar (GX symbol + "Grow Xeno / Business Manager"), sign-in page (wordmark above
  the form; the growth banner side panel was tried and removed at the owner's request), marketing header and footer (wordmark).
- `/invoices` ("Create Invoice", Finance section, `finance.view`): the form has the invoice number,
  dates, currency, billed by/to, line items (add/remove), discount %, tax %, payment details and
  notes. A live preview updates as you type, and **Download PDF** produces a vector A4 PDF via
  `jspdf` (`src/lib/invoices/invoice-pdf.ts`). State lives only in React; there is no DB, storage or
  analytics.

| Check | Result | Evidence |
| --- | --- | --- |
| `tsc --noEmit` | PASS | 0 errors |
| `eslint` (changed files) | PASS | 0 errors; 1 existing `<img>` warning on the marketing hero photo |
| `vitest run` | PASS | 249 tests |
| Browser | PASS | `/invoices` renders; two items + 5% tax gave totals $1,200 / $60 / $1,260; tab title "Create Invoice · Grow Xeno"; icon links served |
| PDF output | PASS | Rendered a 3-item invoice (1 page) and a 28-item invoice (2 pages, table header repeated, totals on the last page) through `buildInvoicePdf` and inspected them |

**Not verified:** the browser's
own file-save dialog when clicking Download PDF. The same `buildInvoicePdf` output was checked
directly instead.

**Follow-ups (2026-10-28 to 2026-11-02, owner-directed):**
- Item descriptions are multi-line (Enter adds a line break), and the breaks carry into the preview and the PDF.
- Quantity 0 (or blank) means a fixed-price item that isn't counted: the amount is the price. The Qty and
  Unit price columns are left out of the preview and PDF when no item has a quantity. When some items do
  have one, fixed-price rows show "—" in those columns. Covered by `tests/unit/invoice.test.ts`.
- A "Show on invoice" checkbox next to Due date (on by default) controls whether the due date is printed.
  Checked in a rendered PDF; the form toggle itself was not tested in a signed-in browser session.

## New Order page redesign (2026-11-02, owner-directed)

**Implemented:** `/orders/new` (`src/app/(app)/orders/new/`). The server actions, payloads and
permissions are unchanged: `createOrderAction`, then `addOrderItemAction` only when a service is chosen.
- Layout: a primary Order details card and a secondary First item card marked "Optional". On wide
  screens (xl) a sticky live Summary panel holds Create order / Cancel. Below xl a sticky bottom action
  bar holds them instead.
- Source is a Fiverr / External segmented control. Fiverr reveals the Fiverr account select in an
  attached inset panel. Reference sits beside Source, with a hint that changes with the source.
- Price shows a USD prefix (the currency the service layer defaults to). Deadline is labelled "Needed
  before processing" but stays optional.
- Services are grouped by category. A growth service reveals channel link, current and required counts
  (labels from `METRIC_*_LABELS`) and a live "current → target" readout, where target = current + required.
- Changing the service resets its counts when the metric changes and clears everything for a
  non-metric service, so stale values never reach the new item.
- Client-side validation now runs before submit and mirrors the server rules (Fiverr account required
  for Fiverr, money format, `safeExternalHref` channel link, whole-number counts, required count).
  Previously a bad channel link created the order and then failed to add the item. Errors show on each
  field, and focus moves to the first one.
- Submit shows a spinner and disables the form. A ref guard blocks duplicate submits. Server errors
  appear in a visible alert next to the actions.
- `src/components/ui/card.tsx`: `rounded-xl`/`rounded-lg` replaced with explicit radii. The scoped
  `--radius` token only resolves on the marketing page, so these corners never rendered before
  (this affects the order detail page and the invoice page too).
- `customer-picker.tsx`: new optional `inputClassName`/`invalid` props, and a rounded dropdown.
  Behaviour is unchanged.

| Check | Result | Evidence |
| --- | --- | --- |
| `tsc --noEmit`, `eslint` | PASS | 0 errors, 0 warnings in changed files |
| `vitest run` | PASS | 254 tests |
| Browser, 1440 px | PASS | Fiverr/External switch, Fiverr account validation and focus, growth fields and target (1,000 + 2,000 → 3,000), invalid link caught before submit, service removal clears values |
| Submit | PASS | Order #124 (reference `TEST-REDESIGN`) created with no item and no deadline. A double `requestSubmit()` produced one order, a success toast, and a redirect to the detail page |
| Tablet 768 px / phone 375 px | PASS | Summary hidden, sticky action bar shown, no horizontal scroll |

**Not run:** the Playwright e2e and axe suites, which need the e2e environment. Their selectors
(`getByLabel("Deadline")`, `getByRole("button", { name: "Create order" })`) are unchanged. Customer
creation inside the picker was not re-exercised; its logic is untouched.

## Dashboard restyle (2026-11-03, owner-directed)

`/dashboard` now uses the New Order page's visual language: a tinted workspace, raised white cards,
tinted icon chips, and a right-hand column on xl screens. The data sources and permission gates are
unchanged: "Your work" requires `orders.view`, "Access control" requires `users.view`, and "Customers"
requires `customers.view`.
- Four stat tiles (New, Active, Due today, Overdue). Due today turns amber and Overdue turns red when
  above zero.
- "Your work" lists the attention items with the order's item-status badges (same tones as the order
  page). Each row links to its order, and there is a friendly empty state.
- A new "Recently completed" card shows the `recentlyCompleted` rows that `getMyWorkSummary` already
  returned but the page never displayed.
- Removed the stale "Next" developer note (it claimed finance and daily statistics did not exist yet,
  and was visible to every user, including workers).
- E2E selectors are kept: the "Good day" h1, the "Your work" h2, and the "Effective permissions" text.

Checked: `tsc`, `eslint`, and `vitest` (254 tests) all pass. In the browser at 1440 / 768 / 375 px there
is no horizontal scroll and no error overlay.

## Orders list restyle (2026-11-03, owner-directed)

`/orders` now uses the New Order page and dashboard look. Queries, visibility redaction, URL filter
state and drag-and-drop logic are unchanged.
- Page: an accent "New order" button with an icon. A tinted workspace holds a List / Board switch
  (still plain links in the URL) and a live order count.
- Filters (`order-filter-bar.tsx`): a white card with a full-height search box and status select. The
  "More filters" button shows a count badge for active hidden filters and opens automatically when one
  is set. Overdue, Due today, Due this week and Has links are now always-visible toggle chips (they were
  checkboxes inside "More filters"). The Overdue chip also clears the sidebar's legacy `due=overdue`
  param. "Clear all" resets every filter but keeps view and page size. The link filter also applies on
  Enter.
- Table (`orders-table.tsx`): inside a raised card, with padded cells, a tinted header and row hover.
  Past-deadline, unfinished orders show the deadline in red with a clock icon (new `isOverdue` row flag,
  computed in `page.tsx`). Expanded items sit in an inset panel with formatted counts. Status stays a
  dot + label (spec §99).
- Board (`orders-board.tsx`): rounded columns with count badges and a "No items" placeholder. Cards
  are raised and show the assignee initial, a progress block and an order-number tag. The column
  highlights while dragging over it. Only class names changed; drag/drop rules are untouched.
- E2E selectors are kept: the "More filters" button, the "Amount"/"Customer" column headers, the
  `#N` order links, and the filter labels.

Checked: `tsc`, `eslint` and `vitest` (254 tests) pass. In the browser: the Overdue chip (12 of 23
orders), the More filters panel, row expansion, Clear all, and the board at 1440 px; the list at
768 / 375 px with no page-level horizontal scroll. Not run: an actual board drag, which would change a
real item's status. Its code is unchanged.

## App-wide restyle (2026-11-03, owner-directed)

The New Order / dashboard / orders style now applies to every signed-in page and `/invoices`. Shared
primitives carry most of it; no data, permission or behaviour changes. Details are in
`docs/DESIGN_SYSTEM.md` ("2026-11-03 update").
- `(app)/layout.tsx`: tinted canvas and a sticky translucent header (`z-20`, under the mobile nav button).
- `ui/page.tsx`: `Section` is a raised card (new `plain` prop for nesting); a stronger `PageHeader`;
  `EmptyState` with an icon; `MetaList` with readable labels.
- `ui/input.tsx`, `ui/button.tsx`, `ui/modal.tsx`, `ui/table.tsx`, `ui/card.tsx`, `ui/pagination.tsx`,
  `ui/disclosure.tsx`: 8px radii, indigo focus/primary, row hover, raised dialogs, bordered pager.
- Hand-styled controls in 12 page files and the layout chrome (sidebar, search, bell, user menu):
  old `rounded-[3px]` and flat field classes replaced. The Finance and Daily Statistics date ranges
  are now segmented switches. The `/invoices` actions use the shared indigo primary.
- Order detail: its nested Sections use `plain`, unrendered `rounded-lg/xl/2xl/md` classes are
  converted to explicit radii, and its extra tinted wrapper is removed (as on dashboard, orders and
  new order).

Checked: `tsc`, `eslint` (0 errors) and `vitest` (254 tests) pass. All 36 signed-in routes return 200
with no error page. Screenshots were reviewed for dashboard, orders, order detail, new order,
customers, finance, users, services/new, daily stats and invoices at 1440 px, and invoices and users
at 375 px (no horizontal scroll). Pre-existing, not from this change: `/settings/system` is linked
in the sidebar but has no page (404).

## Sidebar redesign (2026-11-03, owner-directed)

`src/components/layout/sidebar.tsx` restyled to match the app. Behaviour is unchanged: it receives a
server-filtered tree, remembers collapsed groups, keeps the current page's group open, and works as a
drawer below `lg` (backdrop click and Escape both close it).
- A white panel against the tinted canvas, and a logo header the same height as the top bar (`h-14`).
- Taller rounded links. The current page gets a soft indigo highlight and an indigo icon.
- Child links hang off a guide line under the parent icon, with an indigo marker on the current one.
- The drawer has a blurred backdrop and a raised shadow.
- **Bug fixed:** on `/orders?status=…` every Orders shortcut (Pending, Processing, …) was highlighted,
  because `isNavNodeActive` ignores the query string by design (it decides whether a group is open). New
  `currentNavChild` in `nav-tree.ts` picks exactly one child: path and every href query param must match,
  and the most specific match wins. The existing `isNavNodeActive` behaviour and its tests are unchanged.

Checked: `tsc` and `eslint` clean. `vitest` passes 258 tests, including 4 new `currentNavChild` tests;
the sidebar component test mock now provides `useSearchParams`. In the browser: `/orders?status=PENDING`
marks only "Pending", `/customers` highlights Customers, and at 375 px the drawer opens and closes
with Escape, with no horizontal scroll.

## Orders: single sidebar link + status tabs (2026-11-03, owner-directed)

- `nav-tree.ts`: "Orders" is one link. The nine `/orders?status=…` and `?due=overdue` children are
  removed. Old links using those params still work: the page reads them, and `due=overdue` lights the
  Overdue chip.
- `/orders` list view: a status tab row (All, then each status in lifecycle order) with live counts.
  The tabs replace the sidebar shortcuts and the old "Any status" dropdown. Counts come from the new
  `countOrdersByStatus` (`src/lib/orders/queries.ts`), which uses the same `buildOrderListWhere` as
  `listOrders` (extracted, no behaviour change). So counts honour the actor's scope and every other
  active filter, and can never include orders the actor cannot see. Statuses with 0 orders are hidden
  unless that status is the one selected. Tabs keep the other filters, and the page resets to 1.
- Board view has no tabs; its columns are already per status.

Checked: `tsc`, `eslint`, `vitest` (258). In the browser: the sidebar shows only "Orders"; tabs read
All 23 / Pending 22 / Processing 1; with Overdue on they read All 12 / Pending 11 / Processing 1 and
match the rows; the Pending tab keeps `overdue=1`; `?status=CANCELLED` shows its selected 0 tab and
the empty state; the legacy `?due=overdue` gives 12 rows with the chip on; 375 px has no horizontal
scroll.

## Order detail page redesign (2026-11-03, owner-directed)

`/orders/[id]`. Data loading, redaction (`redactOrderDetail`) and permissions are unchanged.
- Header: an h1 "Order #N" with a status badge (plus "Refunded" when set) and the Notes button in the
  title row. A meta line shows source · reference · created date/by · items assigned. Status actions
  sit on the right: the forward step is primary, Revision is neutral, and Cancelled is a red outline.
  Button names are unchanged.
- New `order-status-stepper.tsx`: a lifecycle tracker (Pending → … → Completed), with Revision shown
  on the Review step and a Cancelled notice. Plus a hint while Pending without a deadline.
- Layout: Items (main) and a timeline Activity feed on the left; a sticky right column with the new
  `order-details-card.tsx` (read-only, with an **Edit** button opening the existing
  `OrderProfileForm`, which gained `onDone` and a Cancel button) and the collapsible "Summary,
  financials & expenses" card. It stays collapsed by default per the owner's 2026-09-28 decision; the
  developer-facing description text is replaced.
- Notes: the panel is no longer `position: fixed` over the breadcrumb. It is still a top-left button
  opening a dropdown (owner's 2026-10-01 request), now in the title row.
- Overdue for the details card is computed on the server (`isOverdue` prop) to keep renders pure.
- Kept for e2e/visibility: the h1 name, "Process order"/status button names, the Notes button name,
  the h2 "Summary"/"Financials" inside the disclosure, and "Total amount" only when prices are visible.

Checked: `tsc`, `eslint`, `vitest` (258). In the browser at 1440 px: Edit opens the form and its
Cancel returns to view mode; Notes opens and closes on Escape; the disclosure reveals Summary,
Financials and Expenses; order #124 stayed Pending (a mis-clicked "Cancelled" dialog was dismissed
without confirming). At 375 px there is no horizontal scroll.

## Outsourced worker profile redesign (2026-11-03, owner-directed)

`/outsourced-workers/[id]`. Data, actions and permissions are unchanged.
- Identity header: initials avatar, name, Active/Inactive badge, "since" date, and mailto/tel
  links. Deactivate stays on the right. The deactivated notice is now an amber callout.
- Three at-a-glance tiles: Assigned, Rates set, Portal access. No money here, so each amount on the
  page appears once (the e2e test counts "1750.00 PKR" exactly twice in Earnings).
- Main column: a Rates card (`service-rates-panel.tsx` restyled: per-unit rate pills, real Edit/Clear
  buttons, a tinted "add a rate" row; same actions) and an Earnings Section (h2 "Earnings" kept)
  with Earned / Paid / Outstanding tiles. Outstanding turns amber when above zero.
- Side column: the new `worker-contact-card.tsx` (read-only, with Edit opening the existing profile
  form, which gained `onDone` and a Cancel button) and a Portal access card.

Checked: `tsc`, `eslint`, `vitest` (258). In the browser at 1440 px: contact Edit and Cancel, and a
rate's Edit and Cancel, with nothing saved. At 375 px there is no horizontal scroll and the tiles sit
three across.

## Page-switch speed (2026-11-03, owner-reported "page switch is very slow")

**Measured (local dev → Supabase `ap-northeast-2`):** a database round trip is ~170-220ms, a Supabase
Auth HTTP call ~180-260ms, and a new DB connection ~0.85-1.3s. Per page: `auth.getUser()` 350-410ms,
the actor/permissions query 200-290ms, then the page's own data. With the old 30s pool idle timeout,
the first click after 30s of reading paid a fresh handshake (the actor query took 1,305ms instead of
~250ms).

**Changes:**
- `src/lib/db/prisma.ts`: pool `idleTimeoutMillis` raised from 30s to 5 min, plus
  `keepAliveInitialDelayMillis: 10_000`. A connection idle for 300s with keepalive was reused (207ms,
  no error). `query_timeout: 15s` is still the backstop. Result: `/finance` after 40s idle took 849ms
  vs 828ms warm (before, the same case paid an extra 1.1-1.3s).
- Order, outsourced worker and employee detail pages: the second-stage queries (pickers, financials,
  earnings, summaries) now run in the same `Promise.all` as the main record. They only needed the id
  and permissions. `notFound()`/permission redirects still run before anything renders.
- Instant feedback: `(app)/loading.tsx` skeleton plus `NavigationProgress` (a top bar from the click)
  sharing `TopProgressBar`. Measured: the bar is visible 4ms after a click and stays until content
  arrives.

**Follow-up, owner-approved the same day:** `getCurrentActor()` switched from `auth.getUser()` to `auth.getClaims()`. Previously it called `auth.getUser()`, a network call
on every page (~350-400ms). The project uses asymmetric ES256 JWT signing keys, so
`auth.getClaims()` could verify the token locally against cached JWKS instead. Trade-off: a signed-out
or revoked session stays accepted until its access token expires (default 1 hour). The DB `isActive`
check still blocks deactivated users immediately.

**Context:** every page is fundamentally several ~200ms trips to Seoul from this machine. Hosting the
app in the same region as the database (or the database nearer the users) removes most of this; the
dev server also adds its own overhead that a production build does not.

**getClaims switch: evidence.** `tsc`, `eslint` and `vitest` (258) pass. Signed in, `/dashboard`
loads as the user; with cookies omitted it redirects to `/login?next=%2Fdashboard`. A token signed
with a different ES256 key but the project's `kid` was rejected ("Invalid JWT signature"), and an
expired token was rejected ("JWT has expired"). Warm page times, before → after: customers ~1.2s →
~0.55s, finance ~1.1s → ~0.55s, dashboard ~1.7s → ~0.95s, orders ~1.9s → ~1.2s, order detail ~1.7s →
~1.2s, outsourced worker ~1.5s → ~1.0s (local dev, same network). `src/lib/auth/actions.ts` keeps its
own `getUser()` (a rare action path, not per page).

**2026-11-03 — New Order: several items, and Duplicate with another service (owner request).**
`/orders/new` now holds a list of items instead of one optional "First item"
(`src/app/(app)/orders/new/order-item-editor.tsx`, `create-order-form.tsx`). "Add another item" appends a
blank item; "Duplicate" inserts a copy right below with the channel link (and counts) kept and the service
left to choose, so the same link can be ordered for another service. Counts still reset when the new
service measures something different, as before. A lone blank item still means "no item yet"; any other
blank item must get a service or be removed. On submit the order is created first, then each item is added
one at a time with the existing `addOrderItemAction`, in on-screen order; any item that fails is reported in
one toast. No server or schema change. Verified in the browser: duplicate kept the link and focused the new
service field; validation focused the first invalid item field; removing every item leaves one blank item.
tsc, eslint and vitest (258) pass. Not verified: an end-to-end submit (skipped to avoid adding another test
order to the database).

**2026-11-03 — Set-password, forgot-password and sign-in pages share one branded frame (owner request:
"this is too flat").** New `src/components/auth/auth-shell.tsx` (dark brand panel + off-white column,
moved out of the login page unchanged). `/auth/reset-password` now greets invited people ("Welcome, <first
name>", "Create password") when `/auth/callback` adds `?welcome=1` for invite links, shows the account email,
and adds a show/hide toggle, a strength meter (guide only; the server still enforces 12+ characters) and a
live "passwords match" check. The expired-link state is a card with "Request a new link" / "Back to sign in".
Verified in the browser at desktop width; tsc, eslint and vitest pass.

**2026-11-03 — Worker deadlines, Settings → System, and countdowns (owner request).**
Implemented:
- An External Worker sees only a Deadline on an order: no source, reference, notes, creator, Summary panel
  or activity. Removed on the server in `redactOrderDetail` (new `orderDetails` visibility flag = `orders.edit`
  or `orders.view.all`), so the values never reach their browser. The deadline they see is the earliest of
  their own items' deadlines. The orders list does the same per row; their date filters match their own item
  deadlines; their search no longer matches reference, notes or customer; the Source filter is hidden; the
  Items count shows only their items.
- Each item stores the worker's deadline (`order_items.deadline`, new `deadline_overridden`). By default it is
  the order deadline minus a gap from Settings → System (`/settings/system`, `settings.view` / `settings.edit`,
  new `app_settings` table): a default number of days plus "at least N days → X days early" rules, counted from
  order creation to deadline (owner's choice), never more than half the lead time. Seeded: default 1 day,
  ≥50 days → 5, ≥10 days → 4. Recalculated when the order deadline changes and, for open orders, when the
  settings are saved. Items set by hand keep their date.
- On the order page each item shows its deadline with a small pencil; clicking it opens a date-time picker
  (Save / Cancel / Use automatic). The item dialog no longer has a deadline field, and saving it no longer
  touches the deadline. New `setOrderItemDeadlineAction` (`orders.edit`).
- Deadlines show as time left in days, hours and minutes, with the exact date in the viewer's timezone
  (`src/components/ui/deadline.tsx`): order page, item cards, orders list, dashboard "Your work".
- Migration `20261103120000_worker_deadlines_and_app_settings` (applied to the dev database) seeds the settings,
  marks existing item deadlines as manual, and fills the rest from their order.
Evidence: unit tests `worker-deadline.test.ts`, `countdown.test.ts`, extended `order-visibility.test.ts`
(no reference/source/notes/order deadline in the serialized worker view); component test
`worker-deadline-settings.test.tsx`; browser check as an External Worker on test order #126 (deadline
19 Nov = order 23 Nov − 4 days; reference, source, order deadline and the other item absent from the page
payload); the bulk recalculation query run against order #126 (2 items updated, second run 0).
Not verified in the browser: the admin views (settings page, pencil editor), because no admin session was
available in the preview browser.

**2026-11-03 — Workers can no longer change a whole order's status (owner request).** The order-level status
buttons (e.g. "Cancelled") are hidden unless the actor has `orders.change_status` and `orders.view.all`
(`canChangeWholeOrderStatus`, src/lib/orders/visibility.ts), and `changeOrderStatusAction` enforces the same
on the server. Before this, any holder of `orders.change_status` (External Worker, Employee) could change the
status of any order, even one with none of their items, by calling the action. Item status buttons are
unchanged. Verified: unit test, and as an External Worker on order #126 the button is gone while "Start" on
their item remains.

**2026-11-03 — Order and item status rework (owner request).**
Implemented as described in docs/ORDERS.md §4 (box at the top). Owner's choices, confirmed directly the same
day: Done counts as complete with no admin review; only an admin sends a done item to Refill; Refunded and
Cancelled are one combined status; the order deadline is required before assigning a worker.
Migration `20261103130000_rework_order_and_item_statuses` (applied to the dev database) maps old item
statuses (Assigned/In progress/Paused → Processing; Internal review/Completed → Done; Revision → Refill),
maps old order statuses (Delivered → Delivered; old Completed → Finalized; Cancelled or refunded →
Refunded / Cancelled), recalculates every other order from its items, and backfills `assigned_at` from the
item's last update. Result on the dev data: 20 Pending, 3 Assigned, 2 Processing, 1 Completed.
Workers see "assigned … ago" under their name on each item (frozen to "done … after assignment" once done).
Revenue is recognized for Delivered and Finalized; worker cost is earned on Done or Cancelled.
Removed: Process Order (button, action, service), the refund toggle and `setOrderRefundedAction`.
Evidence: rewritten `tests/unit/order-state-machine.test.ts` (transitions, every derivation rule, manual
steps); e2e `orders.spec.ts` updated to the new flow (not run here); browser check below.
Known: `tests/e2e/finance.spec.ts` (worker payment) and `tests/e2e/notifications.spec.ts` already used
controls removed by earlier redesigns ("Assigned to" select, "Move to" select) before this change; only the
parts this rework touched were updated.
Workers never see the order's real calculated status, because it depends on other workers' items: on the order
page and the orders list they get a status worked out from their own items only (`redactOrderDetail` and the
list page), the stepper and the status tabs/counts are hidden from them, and the status filter is ignored for
them. Verified as External Worker on order #126: Mark done moved their item to Done and the real order to
Partially Completed by itself, while the worker's page and list showed Completed and contained no trace of
"Partially Completed".

**2026-11-03 — Accept from the orders list and a banner on the order page (owner request).** A worker's own
Pending items show an Accept button on the orders list: on the row (in place of the status; "Accept N" when
several) and on each expanded item. The order page shows a banner ("You have a new task on this order",
Accept task / Accept all) above the progress. All use the existing `changeOrderItemStatusAction` → Processing,
so the same permission and assignment checks apply (`src/app/(app)/orders/accept-items-button.tsx`).
Verified as External Worker on test order #126: Accept on the list row and item; banner Accept moved the item to
Processing with "Task accepted." and the banner disappeared.

**2026-11-03 — For a worker, each item is the order, with their pay (owner request).** Reverses part of the
Phase 10 money rule for one case only: a worker now receives the worker cost of their OWN items
(`redactOrderDetail`, `redactOrderListItems`); other workers' costs, the order price and the customer stay
removed on the server. The orders list for a worker is one row per task (`worker-tasks-table.tsx`: task and
order number, channel, "You earn", status or Accept, the task's deadline, progress) and counts tasks. On the
order page their item shows "You earn …" and the side panel totals it per currency (cancelled items
excluded). Admins and employees keep the order-with-items table. Board cards show the worker their own pay.
Evidence: visibility tests (own pay present, others' absent from the serialized data; pay hidden from
someone who can see all orders but not costs); browser check as Zain (3 task rows, 5,000.00 PKR on #125).

**2026-11-04 — Employee page redesign and Edit Profile (owner request).**
`/employees/[id]`: compact header (initials, name, email, job title, role chips, status, Edit profile), four
work tiles (New, Active, Due today, Overdue; not clickable — no filtered view matches item-level deadlines),
Open work with countdowns, Activity and Completed work in one tabbed card, Profile details (email, phone,
WhatsApp, display name, roles, status, categories, member since, last sign-in), Earnings (Earned / Paid /
Outstanding, All payments link) and Daily statistics (same 30-day totals, Full history link, compact empty
state). The "Not available yet" section with an internal docs reference is removed. Page-shaped loading skeleton.
Edit Profile (`users.edit`): modal, prefilled; saves name, display name, job title, phone, WhatsApp, roles and
active status through new `updateEmployeeProfileAction` → `updateEmployeeProfile` (one transaction, server
validation, audit row, lockout guard). Rules: no changing your own roles or status; a role can only be given by
someone holding every permission in it (also added to `assignRoleToUser`, so Settings → Users cannot be used to
get around it). Email (also the Supabase login) and categories (derived from completed work) are read-only.
Unsaved-changes prompt on Cancel/Escape (`Modal` gained an optional `onCancel`). No "Assign work" button:
items are assigned to External Workers only (2026-10-08).
Evidence: component test `edit-profile-dialog.test.tsx` (prefill, validation, server error keeps values,
success closes and refreshes, self lock, unsaved prompt); the real service run against the dev database on a
temporary user (edit + add role, escalation refused, own-role change refused, own name allowed, deactivate +
remove role, audit rows), then removed. Not verified in the browser: no admin session in the preview.

**2026-11-04 — Employees create and assign work; their page shows that (owner request).**
Employee role permissions widened (docs/PERMISSIONS.md, same date). `/employees/[id]` now shows the
employee's output instead of worker sections: tiles Orders created / Open / Overdue / Awaiting acceptance
(`getEmployeeOutputSummary`: `Order.createdById`, `OrderItem.assignedById`), Recent orders (with a New order
button on your own profile), and an Activity card with Recent activity / Assignments tabs. Removed: the
worker work tiles, open/completed work lists and the Earnings section (employees are salaried, never paid per
item). Categories now come from the orders they created. `/employees` roster: "Open items" → "Open orders".
Not changed: the dashboard's "Your work" card (item-level; an e2e test expects it for admins).

**2026-11-04 — Employee commission, Fiverr fee setting, Settings page sections (owner request).**
- `users.commission_percent` (nullable) set in Edit Profile (`users.edit`; nobody can change their own). Commission
  = % × (order price − Fiverr fee) for Fiverr orders, % × price for External orders (owner's choice), on orders the
  employee created. Earned = Delivered + Finalized; Pending = other open orders; Refunded / Cancelled never count;
  per currency (`src/lib/finance/commission.ts`, `getEmployeeCommission`). Shown only when a percentage is set: a
  "Your commission" card on the dashboard and a Commission card on the employee page (visible to the employee,
  `users.edit` and `finance.revenue.view`).
- New setting `fiverr_fee` (default 20%), `saveFiverrFeeSettingsAction` (`settings.edit`), audited.
- `/settings/system` now lists every setting in a section menu with its current value (Orders → Worker deadlines,
  Finance → Fiverr fee); the chosen section is in the URL. On small screens the menu is a scrollable row.
- Migration `20261104120000_employee_commission_and_fiverr_fee` was applied with node-postgres and recorded in
  `_prisma_migrations` with Prisma's checksum, because `prisma migrate deploy` could not reach the database from
  this machine at the time.
Evidence: `tests/unit/commission.test.ts`, `tests/component/fiverr-fee-form.test.tsx`, extended
`edit-profile-dialog.test.tsx`; real service + query run on a temporary user and orders (no commission → hidden;
self-change refused; 100 USD Fiverr delivered → 8.00 earned; 50 USD open → 5.00 pending; cancelled ignored),
then removed; order-number sequence untouched.

**2026-11-04 — Website inquiries and editable contact details (owner request).**
- The home page contact form used to open the visitor's email app and store nothing. It now saves an `Inquiry`
  (new `inquiries` table) through public `submitInquiryAction`: validated, honeypot, 3 per visitor per 10 minutes
  (keyed SHA-256 of the IP; the IP itself is not stored). The form shows a thank-you state, or an error, in place.
- `/inquiries` (`inquiries.view`, sidebar under CRM): New / Contacted / Closed / All tabs with counts, search,
  Reply by email, status buttons (`inquiries.manage`), who handled it and when. Dashboard: a "New inquiries" card.
- Contact details (email, phone, WhatsApp) are a setting (`site_contact`) edited in Settings → Website → Contact
  details (`settings.edit` = Super Admin). The home page reads them (top bar, contact section, footer, mobile bar;
  phone and WhatsApp only when set). The page stays prerendered (`revalidate = 3600`) and is regenerated on save.
- Migration `20261104130000_inquiries_and_site_contact`, applied with node-postgres and recorded in
  `_prisma_migrations` (Prisma's CLI could not reach the database from this machine).
- No notification on a new inquiry: the notification system has no matching event type yet; the dashboard card
  and the sidebar page are where they appear.

**2026-11-04 — Social profiles, WhatsApp opening message, logos, Settings layout (owner request).**
- `site_contact` gains `whatsappMessage` (default "Hi Grow Xeno, I'd like to know more about your services.",
  given automatically to values saved before it existed), `instagram`, `twitter` (X) and `facebook`. Social fields
  accept a link or an @handle and are stored as full https links; a link to any other site is refused
  (`normalizeSocialLink`). WhatsApp links open with the message typed in (`wa.me/<number>?text=…`).
- Home page: brand logos (WhatsApp, Instagram, X, Facebook; react-icons) as round buttons in the top bar, the
  contact section and the footer, Mail/Phone icons next to email and phone, WhatsApp button with logo on the
  mobile bar. Only the profiles that are set appear.
- Settings page: a section header (group, title, explanation, when and by whom it was last saved, "View only"
  when you cannot edit) above every section; one shared sticky save bar that appears only when something
  changed (Discard / Save changes), and a browser warning before leaving with unsaved changes. Contact details
  is split into Email & phone, WhatsApp (number, message, chat-bubble preview, Try it), Social profiles (shows
  the exact link each entry will save as) and an "On the website" preview.
Evidence: unit tests for link normalization, wrong-site refusal, WhatsApp message encoding and the legacy
default; component test `site-contact-form.test.tsx`; the Settings page viewed signed in; the home page
showing WhatsApp logo links carrying the message.

**2026-11-05 — Category images (owner request).** `categories.image_path` (path in the public Supabase Storage bucket
`category-images`; URL built at read time). New category / Edit dialogs have an image picker (preview, replace,
remove, undo); the server checks the file's bytes (PNG/JPEG/WebP only, SVG refused) and size (≤ 2 MB), stores it
under `<categoryId>/<uuid>.<ext>`, and deletes the replaced file; deleting a category deletes its image. Shown as a
thumbnail on the Categories list and next to the category on the Services list (initial letter when none).
Setup: docs/ENVIRONMENT.md → "Supabase Storage — category images" (the bucket did not exist when this was built).
Migration `20261105120000_category_image` applied with node-postgres and recorded in `_prisma_migrations`.
Bucket created 2026-11-05 in the dev project via the Storage admin API: public, file size limit 2,097,152 bytes
(the same 2 MiB the app enforces; "2MB" would have meant 2,000,000), PNG/JPEG/WebP only, no policies. Verified with
the real service on a temporary category: upload + public URL 200; replace leaves one file; SVG renamed .png and a
2 MiB + 1 byte file refused; deleting the category leaves no files; /_next/image serves a bucket image (200).

**2026-11-05 — Category images are optimized before storage (owner request).** `optimizeCategoryImage` (sharp,
now a direct dependency at the version Next.js already shipped): auto-rotate from EXIF, fit within 800×800 without
enlarging, WebP quality 80, all metadata (EXIF/GPS) stripped; stored as `<categoryId>/<uuid>.webp`. Originals up to
8 MB are accepted (Server Action body limit 9 MB); the stored file must still fit the bucket's 2 MiB limit. The
audit entry records the stored size and dimensions and the original size. Verified on a temporary category: a
4000×3000 JPEG of 2.87 MB with EXIF was stored as an 800×600 WebP of 86 KB with no EXIF; then removed.

**2026-11-10 — Default social catalog, category active state, link field by service (owner request).**
- Default categories YouTube, TikTok, X, Instagram, Facebook with Subscribers (YouTube) / Followers (others), Views,
  Likes, Comments, and Watch Hours on YouTube only (`prisma/seed-catalog.ts`, run by the seed; idempotent, matches by
  slug / metric type, never renames or reprices). Run once on the dev database: 4 categories and 20 services added;
  the existing "Youtube" category and its "Subscribers" service were reused. The owner wrote "4 categories" but named
  five; all five were added. New metric types FOLLOWERS, LIKES, COMMENTS.
- `categories.is_active`: deactivating a category deactivates its active services and marks them
  `deactivated_by_category`; reactivating brings back only those. A service cannot be activated, created in, or moved
  into an inactive category. Inactive categories are hidden from the New service picker but still offered in filters
  and on a service's own edit page. Categories list: status column, Activate/Deactivate with a confirmation that says
  how many services change, "n of m active" count.
- The order item link stays one field (`channelLink`); its label, example and messages follow the service and
  platform (`linkFieldFor`): Channel link (YouTube subscribers, watch hours), Profile/Page link (followers), Video link
  (YouTube/TikTok/Facebook views; YouTube/TikTok likes and comments), Post link / Post or reel link (X, Instagram,
  Facebook likes/comments, X/Instagram views). Orders table and worker task table column renamed "Link".
- Migration `20261110120000_category_active_and_social_metrics` applied with node-postgres and recorded in
  `_prisma_migrations`. Verified: catalog seed run twice (second run adds nothing); cascade on X (manual-off service
  stays off on reactivation; activating a service in an inactive category refused), then restored.

**2026-11-10 — Platform shown with the service name (owner request).** `serviceLabel` ("TikTok · Views"; skipped when
the name already contains the category as a whole word) is used where a service appears on its own: orders list
expanded rows, the board, the worker task list, the dashboard work lists, an employee's assignments, an outsourced
worker's pay rates, and the "New task" notification. The order page and the New Order picker already showed the
category. Not checked visually: there are no orders in the dev database yet; covered by `service-label.test.ts`.

**2026-11-10 — Service dropdown with logos on New Order (owner request).** The native select in each New Order item
is replaced by `ServicePicker` (`src/components/catalog/service-picker.tsx`): a button showing the chosen service's
category logo and "Category · Service", opening a searchable list grouped by category where every option shows its
category image (or the category's initial when it has none). Keyboard: arrows, Enter, Escape, Tab; ARIA combobox +
listbox. `listServicesForOrderPicker` now returns `categoryImageUrl`. `CategoryThumb` moved to its own file
(`category-thumb.tsx`) so it can be used without loading the upload actions. Verified: `service-picker.test.tsx`
(4 tests), full suite 321 passing, and in the browser on /orders/new (YouTube logos shown, selection switches the
link field to "Channel link"). Same picker now used in the Add/Edit item dialog on the order page
(`order-items-panel.tsx`); not checked visually there because the dev database has no orders.

**2026-11-10 — YouTube stats for order item links (owner request).** "When I enter a YouTube channel link, it
should get the channel ID and subscribers; for a video, the current views, likes and comments; update periodically
with the delay set in Settings, or anyone can trigger it; keep the initial in the history; for watch hours generate
the Studio analytics link."
- Links are parsed in `src/lib/youtube/link.ts` (watch, youtu.be, shorts, live, embed; /channel/UC…, /@handle,
  /user/…; custom /c/ URLs are refused with a hint). Subscribers/watch hours need a channel link, views/likes/comments
  a video link. Only the parsed id is sent to the YouTube Data API v3 (`YOUTUBE_API_KEY`); the link is never fetched.
- New Order and the Add/Edit item dialog look the link up while typing (`YoutubeLinkPreview`): title, channel/video
  ID, counts, and the Studio analytics link for watch hours; an empty current count is filled in.
- Each reading is a row in `order_item_stat_snapshots` (INITIAL / MANUAL / SCHEDULED, who triggered it). The first
  reading for a link is the baseline; when no starting count was entered it becomes the starting count and the
  target moves with it (`countsAfterReading`). Every reading moves the item's current count, so progress updates
  itself. Watch hours are private, so they stay manual and get the Studio link.
- Order page: each YouTube item shows its latest numbers, change since start, channel/video ID (copy), last update,
  a Refresh button for anyone who can see the item (30 s cooldown), any error, and the full history.
- Schedule: Settings → YouTube stats (on/off, every 1 hour … 1 week; default 6 hours). Runs from an in-process
  15-minute timer on a long-running server (`src/instrumentation.ts`), from `/api/cron/youtube-stats` with
  `CRON_SECRET` on serverless hosting, and in the background when an order is opened. Finalized/cancelled orders and
  cancelled items stop refreshing; done items keep going (refills).
- Migration `20261111120000_youtube_stats` applied with node-postgres and recorded in `_prisma_migrations`.
- Verified: `youtube.test.ts` (25), `item-stats.test.tsx` (5), `youtube-stats-form.test.tsx` (3); an end-to-end run
  against the database with YouTube responses faked (baseline 0→1,200 moved the target 5,000→6,200; cooldown; the
  schedule picked the item once; history INITIAL→SCHEDULED; a bad link stored its error), then the test order was
  deleted and order numbering reset; in the browser, New Order shows the lookup message and the wrong-link-type
  warning, and the cron route returns 401 without the secret. **Not verified with live YouTube data: no
  `YOUTUBE_API_KEY` is configured yet.** The Settings tab was checked by component test only (the signed-in test
  account has no settings access).

**2026-11-11 — Decimal service rates (owner request).** An outsourced worker's service rate accepts ".4", "0.4",
"25.23" or "25." (`normalizeRate` in `src/lib/outsourced-workers/rate-input.ts`; stored as "0.4", "25.23", "25").
Up to two decimals, matching the stored column. The action no longer rejects a missing leading zero before the
service sees it. Verified by `rate-input.test.ts`; not saved in the browser (the signed-in test account cannot edit
rates, and the two existing workers are real data).

**2026-11-11 — Orders page for outsourced workers; channel names with links (owner request).**
- Every orders table (admin rows, item rows, worker tasks) shows the channel/video name read from YouTube above the
  link (`statsTitle`; links without a reading show the link alone).
- An External Worker's Orders page is now built from their items (`listWorkerTasks`, `src/lib/orders/worker-tasks.ts`)
  instead of paginated orders. Tabs: **To do** (Pending, Processing, Refill; the default), Pending, Processing, Refill,
  and — set apart — Completed and Cancelled, each with a count; a search box (service, channel, order #, note).
- Sorted Pending → Processing → Refill, and within each by the time given, oldest first (most time elapsed)
  (`sortWorkerTasks`, `worker-task-view.ts`).
- Columns: Task, Link (channel name + link), Given (date + time elapsed; "took …" once done), Progress, Analytics
  (YouTube Studio link for watch hours), You earn, Status, and actions: **Accept** (pending), **Complete** / **Refill
  done** (processing / refill, two clicks: Complete → Confirm), **Details**. The deadline is no longer a column.
- **Details** opens a popup with the link, given time, deadline, progress (started at / now / target, delivered of
  required), the latest YouTube numbers, the Studio link, pay, the note, other links, the same actions, and a link to
  the order page.
- Verified: `worker-task-view.test.ts`, `worker-tasks-table.test.tsx` (Accept, Complete with confirm, Studio link,
  popup); full suite 380 passing; in the browser the admin table shows channel names on order and item rows. **The
  worker view has not been seen in the browser**: the only worker with tasks is a real account (Inzmam), and creating a
  test order would leave a gap in the order numbers.
- (same day) **Update** on the worker's task row and in the Details popup: once a metric task is accepted (Processing
  or Refill), the worker enters the current count (`UpdateProgressControl`, same `updateOrderItemProgressAction` and
  own-item rule as the order page; commas allowed). Covered by `worker-tasks-table.test.tsx`.
- (same day) The worker's progress reads as **delivered / required** ("500 / 5,000 subscribers delivered", then "Now at
  1,500"), in the table and the popup, instead of the channel's total against the target. The bar's percentage was
  already delivered-based (`aggregateProgress`).

**2026-11-11 — The worker is told when a task is assigned (owner request).** Message: link, Need, Current, Stop, and
"Click to accept" with a link to the task.
- Worker profile: **Send new tasks by** Email / WhatsApp / Both / Don't send (`OutsourcedWorker.notifyVia`, default
  Both; migration `20261111130000_worker_notify_via` applied with node-postgres). A channel with no email/number is
  skipped, and the form warns about it.
- On assigning a new worker (`assignOrderItemWorkerAction`): the email is sent through Resend
  (`ResendEmailProvider`, logged in `message_logs`); the dialog then shows a confirmation step — email sent / failed
  (Resend's reason) / skipped, and **Send on WhatsApp**, a `wa.me` link with the message written (owner's choice:
  prefilled, the admin presses Send; no WhatsApp Business account). **Message worker** on an assigned item reopens
  that step, with Send email / Send again.
- Accept link `/orders?open=<item>` (also the in-app notification's link): the worker's Orders page opens a short
  popup with the message's details (link, Need, Current, Stop at, Given, You earn) and **Accept**; "Show all details"
  expands it. A signed-out worker signs in first and lands back on it (`next` keeps the query).
- Verified: `assignment-message.test.ts` (owner's watch-hours example, WhatsApp numbers, Resend request/error),
  `assignment-delivery.test.tsx`, `worker-tasks-table.test.tsx` (accept-link popup), `worker-notify-via.test.tsx`.
  **Not done live:** no real assignment or email was sent (it touches real orders and workers); with the
  `resend.dev` sender, email only reaches the Resend account owner until a domain is verified.

**2026-11-11 — Orders page on phones (owner request).** Below the `md` breakpoint (768px) the Orders page has its own layout; larger screens are unchanged.
- **Order cards** replace the 970px table: order #, customer, service (+N more), status, channel name and link, a progress bar with delivered / needed (`orders-table.tsx` `OrderCard`). Tapping a card opens the order; the link and Accept stay separately tappable.
- **Worker task cards**: service, status, channel, delivered / required, time since given, pay, Studio link, Update progress, and a full-width Accept / Complete (`worker-tasks-table.tsx` `TaskCard`). Details open as a bottom sheet (`SHEET_CLASS` in `components/ui/modal.tsx`).
- **Filters**: a search box and one Filter button with a count of active filters, opening a bottom sheet with the quick filters and all pickers (`order-filter-bar.tsx`).
- **Header**: no breadcrumb or description; New order is a floating + button; List / Board is hidden (the status tabs do that job on a phone).
- **More orders**: the first page grows by 25 when the end of the list scrolls into view (`load-more.tsx`, via `size`), up to 100, then a link to the next page.
- **Loading**: a placeholder shaped like the cards (`orders/loading.tsx`). Tabs and buttons are at least 44px tall. The app's outer padding is 16px on phones (`(app)/layout.tsx`).
- Not built: swipe gestures (actions are visible buttons instead) and a custom pull-to-refresh (the browser's own pull-to-refresh reloads the page).
- Evidence: `tests/component/orders-mobile.test.tsx` (6), phone-card tests in `tests/component/worker-tasks-table.test.tsx`; checked in the browser at 320px, 375px and 1280px.

**2026-11-11 — Order detail page layout (owner request: "messy on phone", not great on desktop).**
- Items are rows divided by hairlines inside the one Items card, not a shadowed card per item inside it (`order-items-panel.tsx`).
- Each item: only the name and status share a row with Edit / Remove, so the rest uses the full width (on phones the old layout squeezed it to ~120px).
- Progress is a bar with delivered / needed ("150 / 1,025 subscribers delivered · now 158 · target 1,033") and an inline Update (`ItemProgress`).
- YouTube stats are a flat section with one tinted strip of numbers, not a box of boxes (`item-stats.tsx`).
- Worker and deadline sit side by side from `sm` up, under small headings; the next step (Accept / Mark done) leads the actions and fills the width on a phone.
- Phones: cards run edge to edge (`PHONE_FLUSH` in `components/ui/card.tsx`, also used by the Orders list); no breadcrumb; the status stepper is one line with a segmented bar ("Pending · Step 1 of 7 · Next: Assigned") instead of seven circles that scroll sideways.
- Evidence: all 413 tests pass; checked in the browser at 375px and 1280px on a real order (no data changed).

**2026-11-11 — Dashboard redesign (owner request: "this looks unprofessional").** `src/app/(app)/dashboard/page.tsx`, `src/lib/dashboard/queries.ts`.
- **Business view** (anyone who sees every order): date and greeting, New order; one strip of four linked numbers (open orders, unassigned items, overdue items, due this week); **Needs attention** (overdue, then unassigned, then pending more than a day after assignment, up to 8, each with its reason); **Recent orders** (5, customer and amount only when the viewer may see them); side: **This month** (revenue, worker cost, expenses, profit by currency, gated by `finance.revenue.view` / `finance.profit.view`), **Orders by status** (stacked bar, each status links to the filtered list), **New inquiries**, **At a glance** (customers, active users). An admin who is also assigned work sees **Assigned to you**.
- **Worker view** (sees only their own items): to accept / in progress / due today / overdue, **Your tasks** with delivered / needed progress, deadline and pay, **Recently completed**, and **Your earnings** (to be paid, earned, paid, value of open tasks, from `getWorkerEarnings`).
- Removed the "Your account / Effective permissions" card.
- Phones: panels run edge to edge, numbers in a 2×2 grid.
- Evidence: viewed as Inzmam (External Worker) and as a Super Admin at 375px and 1280px; all 413 tests pass.

**2026-11-11 — Order item updates thread (owner request: "the updates should be like a chat system… an input for the number update like watch hours… then he can put screenshot and custom text there").**
- Each order item has a thread of updates (`OrderItemUpdate`, migration `20261111140000_order_item_updates`). A post carries any of: a new count, text (up to 2,000 characters), up to 4 screenshots. A count sets the item's current count, like the old Update did, and records the previous value.
- **Prominent button**: "Post update" (or "Updates" when read only) with the number of posts, beside Accept / Complete on the worker's task cards and table rows, in the task details popup, and on each item of the order page. "Update count" next to an item's progress opens the same thread. The old inline count editor (`update-progress-control.tsx`) is removed.
- **Thread**: chat bubbles, own posts on the right; each shows who (worker or team), when, the count with its change ("Watch hours 775 (+120)"), the text and the screenshots. Opens as a bottom sheet on phones.
- **Who**: the team (`orders.view.all`) can read and post on any item and set the count; the assigned worker (with `orders.change_status`) can read and post on their own item unless cancelled, and set the count once accepted (`updatePermissions`, unit-tested).
- **Screenshots**: shrunk in the browser to 1600px, then checked by their bytes on the server, re-compressed to WebP and stripped of metadata; stored in the private `item-updates` bucket (created on first use) and served by the app at `/api/item-updates/[updateId]/[index]` after the same access check, so the browser never contacts Supabase (the CSP allows images from 'self' only; signed Supabase links were tried first and blocked by it).
- End-to-end test (owner-approved, 2026-11-11): Inzmam posted "Test update from setup, please ignore. Count unchanged." with count 1 (±0) and one generated screenshot on order #2; the update saved, the image loaded through the route, and the order's creator received "Update on Youtube · Watch Hours · #2".
- **Notifications** (revised 2026-11-11, owner request: "for all who have access to the order, but not other outsourced workers"): every post notifies every active user who can see all orders (`orders.view.all`, resolved with direct DENY/ALLOW precedence by `listActiveUserIdsWithPermission`) plus the item's own worker, never the author and never workers on the order's other items (`updateRecipients`, unit-tested). The worker's link opens their task list; the team's opens the order page. New event `ORDER_ITEM_UPDATE_POSTED`, in-app only. Each post is also written to the order's activity and the audit log.
- Evidence: `tests/unit/order-updates.test.ts` (9), `tests/component/item-updates.test.tsx` (6), updated `tests/component/worker-tasks-table.test.tsx`; all 431 tests pass. Opened in the browser as Inzmam on phone and desktop (thread loads, composer shows "Watch hours now"); no update was posted on the real orders.

**2026-11-11 — Screenshot requests (owner request: "an outsourced worker can ask for screenshots of work… admins should see a badge until that request is fulfilled").** Migration `20261112090000_screenshot_requests`.
- **Ask**: the item's worker taps **Ask for screenshots** (task cards, task table, task details, the order page, and inside the updates thread). A popup takes an optional message; with none, the button reads "Just notify the team" and the request is just the notification. One open request per item; while it waits the button shows "Screenshots requested" (`requestScreenshots`).
- **Team badge until answered**: an amber count on **Orders** in the sidebar (links to `/orders?screenshots=1`), "Screenshots requested" on the order in the Orders list (phone and desktop), "Screenshots requested · Answer" on the item on the order page, the first rows of the dashboard's **Needs attention**, and a "Screenshots requested" quick filter. Requests on cancelled items or closed orders don't count.
- **Answer**: in the thread a request shows as an amber card (who asked, the message, "Waiting for the team"). For the team the reply box starts ticked "Answer Inzmam's screenshot request"; sending text and/or screenshots (paste, drop or pick, up to 4) closes it ("Answered by …"); unticking posts a normal update. Only the team can answer; a second answer racing the first is refused.
- **Notifications**: asking notifies the team ("Screenshots requested: …"); the answer notifies the team and that worker ("Screenshots sent: …"), never other workers.
- Evidence: 10 new component tests (asking with and without a message, waiting state, the request and answered cards, answering and unticking, the list badge); all tests pass.

**2026-11-11 — "Can't continue" and reassigning what's left (owner request).** Migration `20261112100000_withdraw_requests` (`request_type`, `resolution_note` on `order_item_updates`).
- **Worker**: **Can't continue** on their task (cards, table, details popup, order page). The popup shows how far they got ("400 of 1,000 subscribers done"), takes an optional reason, and explains they're paid for their part. Once sent: "Waiting for reassignment". The item itself doesn't change until the team acts (`requestWithdraw`).
- **Team flag**: red "Can't continue" on the order in the Orders list, first in the dashboard's Needs attention, counted in the sidebar badge on Orders ("worker requests"), included in the "Worker requests" filter, and a red panel on the item on the order page: who, done / left, the reason, **Reassign what's left** and **Keep with {worker}**.
- **Reassign what's left** (`reassignRemainder`, one transaction): pick another active worker (with their current load); their cost for the remainder is filled from their rate and editable; the previous worker's pay is suggested in proportion to what they did (e.g. 400/1,000 of 1,600 = 640.00) and editable. Saving marks the old item **completed** with its target cut to what was delivered (500 of 1,000 → a done item of 500; cancelled only if nothing was delivered) at that pay (revised 2026-11-12, owner request), creates a new item (same service, link, links, worker deadline and target, starting where the old one stopped, so it asks for the remaining 600) assigned to the new worker, closes the request ("600 subscribers moved to Taimoor"), records it in activity and audit, notifies everyone on the order, and sends the new worker their task (in-app, email/WhatsApp step).
- **Keep with worker** closes the request with no change and tells the worker.

**2026-11-11 — Worker workload (owner request: "completed/total – remaining count").** `src/lib/outsourced-workers/workload.ts` (pure, unit-tested) and `workload-queries.ts`.
- Active = pending, processing, refill. Per unit (never mixing units): tasks, delivered / required, remaining, % — the owner's example (watch hours 1,000/1,500/2,000/2,500/3,000, 500 done on each) reads "5 active · 2,500 / 10,000 delivered · 7,500 left".
- Shown on the worker's page (**Current workload**, with a link to their orders), on their own dashboard (**Your workload**), and under each worker when assigning or reassigning ("3 active · 2,500/10,000 watch hours (7,500 left)" for the item's unit, or "Free · no active tasks").
- Evidence: `tests/unit/workload.test.ts` (5), new component tests for Can't continue (popup, waiting state, thread card and resolution, list badge); all tests pass.

**2026-11-12 — Invited people stay inactive until they set a password (owner request).** Migration `20261112110000_invite_pending` (`users.invite_pending`, `users.invited_at`).
- Inviting a worker (portal access) or a team member creates the profile **inactive** with `invitePending`; setting the password from the invite link (`updatePasswordAction`) switches on only a pending invite, never someone an admin deactivated.
- Worker page: "Invite pending" (tile and Portal access) with when it was sent and **Resend invitation** (`resendOutsourcedWorkerInviteAction`, a fresh one-time link on the same branded email; the set-password page still greets them as new). "Has portal access" only after the password is set. Settings → Users shows "Invite pending" instead of "Inactive".
- Data: Zain Ul Abideen (invited 11 Nov, never signed in) marked pending.
- Evidence: `tests/component/worker-login-control.test.tsx` (3); all 479 tests pass; checked on the worker page in the browser.

**2026-11-12 — Accept / Reject before anything else, notification links, access review (owner request).**
- **New tasks**: before accepting, a worker sees only **Accept** and **Reject** (task cards, task table, details and accept-link popups, order page). Post update, Ask for screenshots and Can't continue appear only after accepting, and the server enforces the same: `updatePermissions` refuses posts on a pending task, screenshot requests and "can't continue" need the task accepted.
- **Reject** (`rejectTaskAction` → `rejectTask`): only the assigned worker, only before accepting; optional reason; the item goes back to unassigned (no worker, no cost), activity and audit record it, the team is notified, and it shows as Unassigned in Needs attention.
- **Notification links on the same page** (e.g. on Orders, opening a task's updates or accept popup) now open the popup without a refresh: the task list and the order page's items remount when `?open=` / `?updates=` change. Opening a notification also marks it read.
- **Access review fixes**:
  1. A worker could change the status of (complete, cancel, send to refill) an item NOT assigned to them by calling `changeOrderItemStatusAction` / `cancelOrderItemWithAdjustedCostAction` directly: the admin transition table applied. Now anyone without `orders.view.all` may only change items assigned to them.
  2. The team's internal order notes (`internalNotes`, which can mention pay) reached workers on their order pages; they're now removed by `redactOrderDetail` and the Notes button is hidden for workers.
  3. `addOrderNoteAction` (needs `orders.comment`, which External Workers hold) didn't check the order was visible: a worker could add internal notes to any order. Internal notes are now team-only (`orders.view.all`).
  4. When the remainder is reassigned, the worker who stopped is no longer told who took over.
  Reviewed and already correct: updates thread and image route, screenshot / can't-continue requests, progress, YouTube refresh, the order page redirect, dashboard business view, workload, sidebar counts, list badges.
- Evidence: worker table tests (Accept/Reject only, Reject with reason), rule tests, visibility test now checks internal notes don't reach a worker; all 482 tests pass.

**2026-11-12 — Wrong YouTube links block the item; assign while creating; flat order forms on phones (owner request).**
- A YouTube item's link must be a channel or video link of the right kind for the service (`youtubeLinkProblem`), checked on the New Order form, the order page's Add/Edit item dialog and the server (`resolveMetricFields`). A well-formed link YouTube has no channel/video for also blocks the forms (the live preview reports it); other look-up failures (API down, not configured) only warn.
- New Order: each item can be assigned to an outsourced worker (with rate, current load and an editable cost from their rate). Assigning needs the order deadline. The items are assigned right after they're created, which sends the email; when WhatsApp messages are ready, a "Let the workers know" step shows before going to the order.
- Phones: the New Order sections are full-width bands, items are divided rows, and the Fiverr panel, YouTube preview, add-item box and stats grid lose their inner boxes.
- Evidence: `tests/unit/order-item-draft.test.ts` (link rules, validation, cost from rate); checked in the browser at phone width (wrong kind, missing video and real video in the Add item dialog; worker picker and deadline check on New Order); all 493 tests pass.

**2026-11-12 — Channel links shown as the @handle (owner request).** A link typed as `youtube.com/channel/UC…` (or `/user/…`) is swapped for `https://www.youtube.com/@handle` once YouTube returns the channel's handle (`snippet.customUrl`, `readableChannelLink`): in the New Order and Add/Edit item forms as soon as the look-up finishes, and on the server whenever the item is read (save, refresh, schedule), so older items change too. The UC… channel id stays saved in `statsSourceId` and shows under the link with a copy button. Evidence: handle and link tests in `tests/unit/youtube.test.ts`; checked in the browser with `UCy-i8IvDtFI7Lrpd-aev2-Q` → `@courtniecotterell`; all 497 tests pass.

**2026-11-12 — Worker balance only from confirmed work (owner's rule).** `workerPayStage`: a done item counts as earned only once its order is Completed, Delivered or Finalized; an item the team closed with pay (cancelled with an adjusted cost) counts straight away. Done items on open orders show as "Awaiting confirmation", and assigned / processing / refill items as "In progress". The worker dashboard shows Available balance (earned − paid), Earned, Paid, Awaiting confirmation and In progress; the worker's admin page shows the same. Evidence: `tests/unit/worker-pay-stage.test.ts`; Inzmam's dashboard now shows 160 PKR available, 1,600 awaiting (Watch Hours on #2, marked done at 1,000 / 4,001), 1,600 in progress; all 501 tests pass.

**2026-11-12 — Accept delivery, and Done only when YouTube shows the target (owner request).** Migration `20261112130000_item_delivery_accepted` (`order_items.delivery_accepted_at`, `delivery_accepted_by_id`; done items on already-completed orders are backfilled as accepted).
- Pay stages (`workerPayStage`) now follow the item, not the order: **In progress** = not marked done by the worker; **Awaiting confirmation** = marked done, the team hasn't pressed **Accept delivery** yet; **Earned** = delivery accepted, or closed by the team with pay. Any later status change (e.g. a refill) clears the acceptance. Reassigning the remainder accepts the old item's part.
- Order page: a done item shows "Awaiting acceptance" with **Accept delivery** (team: `orders.view.all` + `orders.change_status`), or "Delivery accepted". Accepting logs activity and audit and notifies the worker. The worker's Completed tab shows "Awaiting acceptance" / "Accepted".
- Marking done reads YouTube first. A worker can mark a YouTube subscribers / views / likes / comments item done only once the count reaches the target (`completionBlocker`, checked on the server too); until then Complete / Mark done is off with the reason and a button to check YouTube again. Watch hours (private) and other platforms aren't checked.
- Evidence: `tests/unit/worker-pay-stage.test.ts` (stages, blocker), worker table test (Complete off with a check-again button); as Inzmam: Complete off for 234 / 1,033 subscribers, Watch Hours shows "Awaiting acceptance", dashboard 160 available / 1,600 awaiting / 1,600 in progress; all 507 tests pass. Team's Accept delivery not tried in the browser (signed in as the worker).

**2026-11-13 — In revision, and elapsed time up front for workers (owner request).**
- New order status **In revision** (migration `20261113090000_order_in_revision`, enum value `IN_REVISION`; applied 2026-11-13). From Completed, Delivered or Finalized an admin presses **Send for revision** (optional note of what needs changing); from In revision, **Mark delivered** again or Refund / Cancel. It's a manual status, so it stays while items are sent to Refill and done again. Delivering again keeps the first `deliveredAt`; an order in revision still counts in revenue (finance and reports include `IN_REVISION` with a delivery date). The stepper shows it at Completed with an "In revision" note.
- Worker Orders page: how long since the task was given is a bold "20h 5m elapsed" pill (or "taken" once done): top right of each card on phones, and in a **Time & progress** column right after Link in the table, with the progress under it. The details popups use the same.
- Evidence: state-machine tests for revision; worker table tests for the column order and elapsed time; checked as Inzmam on a phone and at 1280px; all 510 tests pass.

**2026-11-13 — YouTube history: one row per day, closed at 00:00 PKT (owner request).** No schema change. Each item's history keeps one row per Pakistan day (UTC+5): a reading during the day (Refresh, the periodic refresh, opening the order) updates that day's row instead of adding one; the first reading (starting point) keeps its own row. The end-of-day reading (`/api/cron/youtube-stats?dayEnd=1`, `vercel.json` cron `0 19 * * *` = 00:00 PKT) reads every tracked item and records it under the day that just ended, stored at 23:59:59 PKT of that day (`stat-day.ts`): checked at 00:00 on 2 Jan, it's 1 Jan's final count. History shows the Pakistan date with the time, or "day end". Existing rows were left as they were (owner's choice). Evidence: `tests/unit/stat-day.test.ts`; history checked on order #2; all 514 tests pass. The cron itself runs only once deployed to Vercel.

**2026-11-14 — Services choose which YouTube stats to track (owner request).** Migration `20261113120000_service_tracked_stats` (`services.tracked_stats text[]`, applied; existing services set to views/likes/comments for video services, subscribers for subscriber services, none for watch hours). The service form has a switch per stat (Subscribers, Views, Likes, Comments); the progress stat is always on (`tracked-stats.ts`). Only those are read from YouTube and saved in each reading (others stay empty; a video service following subscribers also reads its channel, one more request), and only those show in the order page's stats and history, the worker's task details and the New Order link preview. Evidence: tracked-stats unit tests, item stats component test (watch hours shows no stats or history); on order #2, Watch Hours shows only the channel and Studio link and Subscribers only subscribers; all 517 tests pass.

**2026-11-14 — Item header: assignee avatar, category logo (owner request).** On the order page each item's header shows who it's assigned to as an avatar on the left (initials; dashed when nobody is). People who can assign click it to open Assign (a pencil marks it); others just see it. Next to it the category logo and the service name replace "Service · Category". The "Worker" label reads "Assigned to". Evidence: checked as Inzmam on a phone (no "Worker" on the page, avatar without the pencil); all 517 tests pass. The admin click wasn't tried in the browser (signed in as the worker).

**2026-11-14 — Item link in the header (owner request).** The item's link now sits under the service name in its header as "@handle | link icon | Studio": the handle links to the client's link, the icon opens the channel by its ID (`youtube.com/channel/UC…`; left out when the link already is that), and Studio opens the channel's analytics. A `/channel/` link shows the channel title, a video its title, other platforms the site name (`src/lib/youtube/link-parts.ts`). The channel/video ID is no longer printed in the stats block, and its title link, the watch-hours Studio link and "Open link" in the progress line are gone. Evidence: link-parts unit tests and the updated item stats test; on order #2 the header shows "@live8learn | icon | Studio" with the right URLs; all 521 tests pass.

**2026-11-14 — Stats block trimmed, Refresh beside the progress bar (owner request).** The stats block no longer shows the channel name, "Updated … ago" or the watch-hours "private to the channel owner" note; it shows only the followed stats, history and any error, and nothing at all when there are none (watch hours). Refresh sits at the end of the progress bar row; when it last read shows on hover (`RefreshStatsButton`). Evidence: item stats component tests; order #2 checked in the browser; all 522 tests pass.

**2026-11-15 — Orders page for workers: no sideways scroll, "progress rings" design (owner request).** The whole page scrolled sideways because the table header's screen-reader label escaped the table's scroll box; the shared `TableWrap` is now `relative`, which fixes it for every table. Of five designs shown, the owner picked "progress rings": each task is one compact row with a progress ring, the service and order, the channel link and delivered count, status and pay, and the elapsed time large on the right, coloured by age (green under a day, amber to three days, red after). Every action is in a "⋯" menu (`src/components/ui/action-menu.tsx`, on the browser's popover layer so a card or popup never clips it): Accept/Reject before accepting; otherwise Complete (off, with what's left, until YouTube shows the target, plus Check YouTube again), Post update, Ask for screenshots, Studio, Open on YouTube, Details, and Can't continue in red. Complete from the menu asks to confirm. The same row works on phones (status and pay under the link, elapsed top right). The details popup matches: ring, status, pay and elapsed in the header, the link with Studio, a Delivered / Required / Now at / Stop at strip, given and deadline, YouTube numbers, note and links; the next step is a button and the rest sits in its "⋯" menu. Evidence: rewritten worker tasks component tests; checked on the Orders page as Inzmam at desktop and phone widths (no sideways scroll, menus open in place, including above the popup); all 520 tests pass.

**2026-11-15 — Task popup figures say what they mean (owner request).** The worker's task popup now shows Started at (the count when it was given), Current (on YouTube now), Completed (of how many needed) and Remaining (with the stop-at number, green "target reached" at zero), followed by one sentence, e.g. "Started at 8 subscribers. 269 of 1,025 completed, 756 to go; stop at 1,033." Evidence: worker tasks component test; checked on order #2's Subscribers task as Inzmam; all tests pass.

**2026-11-15 — Channel-ID link in the worker's task popup (owner request).** The popup's link line reads "channel name and link | link icon | Studio": the icon opens the channel by its ID (`youtube.com/channel/UC…`), left out when the saved link already is that (`WorkerTask.channelIdUrl`). Evidence: worker tasks component test; on order #2's Watch Hours task the icon opens `youtube.com/channel/UCmStV30xz5zTWtz3NfBqzbg`; all 521 tests pass.

**2026-11-15 — Task popup trimmed (owner request: "more clean and compact").** The captions under Started at / Current / Completed / Remaining and the summary sentence are gone; Given and Deadline sit on one line; the "On YouTube" list leaves out the number already shown as Current (and is hidden when nothing else is left). Evidence: worker tasks component test; order #2 checked as Inzmam; all 521 tests pass.

**2026-11-15 — Logo + service name, Studio in the row, and the team's Orders list redesigned (owner request).** Worker rows and the task popup show the category logo then the service's own name ("Subscribers") instead of "Youtube · Subscribers"; a watch-hours row has a Studio link next to the channel. The Orders list for admins and employees uses the same progress-rings design (`orders-table.tsx`): one compact row per order with a progress ring, order number and customer, the first service as logo + name (+N more, which opens the items), the channel, status and amount, and the deadline; the row opens the order; a "⋯" menu holds Accept (the viewer's own pending items), Open order, Show items and Open on YouTube. Opened items show a small ring, logo + service, the assignee's initials and name, delivered of needed, status, and their own "⋯". Same row on phones. Redaction is unchanged (customer and amount still only when visible). Evidence: orders list and worker tasks component tests; worker rows checked as Inzmam; all 522 tests pass. The team view wasn't seen in the browser (signed in as a worker).

**2026-11-15 — Order page items compact and clean (owner request).** Each item on the order page: the header line holds the assignee avatar (admins click to change), category logo + service, status (and Awaiting acceptance / Delivery accepted), the link line, and a "⋯" menu with everything secondary (Post update, Ask for screenshots, Assign / Change assignee, Message worker, Links, Send to refill, Cancel item, Edit item, Can't continue, Remove item; Reject before accepting). Under it a progress ring with Started at / Current / Completed / Remaining and Refresh. The YouTube stats box leaves out the number already shown as Current. One footer line: Assigned to (pay, time since assigned), the deadline, and only the next step as a button (Accept, Mark done / Refill done, Accept delivery). Evidence: item stats component tests; order #2 checked as Inzmam at desktop and phone widths (page about 270px shorter, no sideways scroll, menu opens in place); all 522 tests pass. Admin-only menu items weren't tried in the browser (signed in as a worker).

**2026-11-15 — Compact Items header on the order page (owner request).** The Items card header is one line: "Items (2/3 assigned)" with no icon or subtitle, and "+ Add" on the right for people who can add items (the separate Add item row is gone; an empty order still shows its Add item prompt). Evidence: order #2 checked as Inzmam ("Items (2/2 assigned)", no Add for a worker); all 522 tests pass. The Add button wasn't seen in the browser (signed in as a worker).

**2026-11-15 — Customers show their orders; the Orders list shows each order's source (owner request).** The Customers list has Orders (count, linking to the customer's orders) and Last order columns. A customer's page lists their orders (latest 25, "See all" opens the Orders list filtered to them) in the Orders list's design, only for people who see every order. On the team's Orders list each order shows its source next to the number: a Fiverr order shows the Fiverr profile's name; an External order shows an "External" button that opens its details (reference, customer with email and phone, order date, notes). Admins and employees only: the source is built on the server by `orderSourceInfo` (`src/lib/orders/source-info.ts`), which returns nothing unless the actor sees both order details and parties, so it never reaches a worker's page payload; the row building moved to `order-table-rows.ts` so the Orders page and the customer page share the same rules. Found while checking: global search let a worker search by an order's external reference and showed "Ref …"; it now does neither for anyone without order-detail visibility. Evidence: order-source-info unit tests (worker gets null), orders list component tests (Fiverr name, External popup, nothing when null); as Inzmam the Orders page payload has no source data and /customers is forbidden; all 529 tests pass. The team views (customers pages, source chips) weren't seen in the browser (signed in as a worker).

**2026-11-15 — Customer username; customer page redesigned (owner request).** Customers have a username (migration `20261115100000_customer_username`, applied with the owner's OK: `customers.username` not null, existing customers set to their name, trigram index). Left empty when creating or editing, it is the name (`customerUsername`); the list shows it under the name when different, and customer search (list and the order form's picker) matches it. The customer page now has a header card (initials, name, @username, type, email and phone as links, Edit opening the form in a popup, Delete) with an Orders / Open / Spent (per currency, without cancelled or refunded orders; only for people who see prices) / Last order strip; the orders as the main column; and an About card (notes, first order, customer since, updated). Orders and figures only for people who see every order. Evidence: customer-username unit test; SQL check after the migration (3/3 customers have their name as username; Cpiplo 2 orders, 400 USD); all 531 tests pass. The page itself wasn't seen in the browser pane (signed in as a worker).

**2026-11-15 — Fixes and a Fiverr account filter (owner report).** Clicking "External" logged hydration errors because the popup sat inside a `<p>` in the order row; that line is now a `<div>`. The `interest-cohort` entry was dropped from the Permissions-Policy header (browsers no longer recognise it and logged an error). The Orders list has a "Fiverr account" filter (inactive profiles marked), only offered and only applied for admins and employees (`?fiverrAccount=` is ignored for anyone else). Evidence: component tests for the filter, its absence without the list, and the popup not being inside a paragraph; all tests pass. Not seen in the browser (signed in as a worker).

**2026-11-15 — Compact Orders page header (owner request).** The Orders page header is one line: "Orders" on the left; the List/Board switch and New order on the right. The breadcrumb, the description and the "2 tasks / N orders" count are gone (the status tabs already show the counts); "Drag an item to change its status" moved to the Board button's tooltip. Phones keep the title with the tabs straight under it. Evidence: checked as Inzmam at desktop and phone widths; all tests pass.

**2026-11-15 — Post update for the team on the Orders list, Accept on the row, blinking pending tasks, unread update badges (owner request).** The team's Orders list offers "Post update" in each item's "⋯" (and in the order's "⋯" for a one-item order), opening the item's updates. A worker's task waiting for an answer shows Accept and Reject right on the row (not only in "⋯") and the row blinks softly amber (still without animation for people who prefer reduced motion); the same blink marks the item on the order page. Every order row, item row and order-page item shows a red badge with the number of the viewer's unread update notifications; clicking it opens the updates, which marks those notifications read (and refreshes the page so the badge and the bell count drop). Update notifications already link to their item (`updates=<itemId>`), so unread counts come from them (`src/lib/notifications/item-updates-unread*.ts`); `getItemUpdatesAction` marks them read only after the thread loads, so only for an item the viewer may open. Evidence: unit tests for reading the item from a link and counting; component tests for the row Accept/Reject and blink, badge opening updates, team Post update and badges; as Inzmam the new task #5 blinks with Accept/Reject and Watch Hours shows 5 new updates; all 541 tests pass. Clicking a badge in the browser wasn't done (it would mark Inzmam's real notifications read).

**2026-11-16 — Order activity as a readable timeline (owner request).** The order page's Activity is grouped by day (Today, Yesterday, then dates, PKT), newest first. Each entry has an icon and colour for its kind (created, item added, status change, assigned, moved to another worker, update posted, YouTube count, screenshot request, can't continue, note), the person with their initials, the item as a chip (category prefix dropped, full name on hover), and the details laid out: status changes as from → to badges in the status colours, assignments with who and the pay, handovers from → to, update contents and YouTube counts as small tags. Entries done by the system (order status worked out from its items, YouTube counts) carry an "Auto" tag. Each shows the time and, within a day, how long ago (exact date on hover). The first 12 show, with "Show all N". Entries only store a sentence and an action code, so `describeActivity` (`src/lib/orders/describe-activity.ts`) reads them back, falling back to the sentence for anything unknown. Evidence: unit tests on every kind found in the data, component tests for the layout and paging; all 550 tests pass. Not seen in the browser (the signed-in worker can't see Activity).

**2026-11-16 — Customer WhatsApp number (owner request).** Customers have an optional WhatsApp number (migration `20261116090000_customer_whatsapp`, applied with the owner's OK: `customers.whatsapp_number`, nullable, no data changed). It is on the New customer form and the Edit popup (digits, spaces, dashes, brackets and a leading + accepted), and the customer page shows it as a green WhatsApp chip that opens a chat (`customerWhatsappUrl`: "+92 300 123-4567" → wa.me/923001234567). Evidence: unit test for the link; all 552 tests pass. Not seen in the browser (signed in as a worker).

**2026-11-16 — New customer as a popup (owner request: "simple and plain").** "New customer" on the Customers page (and "Add the first customer" on an empty list) opens a popup: Name and Username side by side, Type, Email and Phone side by side, WhatsApp, Notes, then Cancel / Create customer; creating opens the new customer's page. `/customers/new` still checks `customers.create`, then opens the same popup (`/customers?new=1`, dropped from the address on close). The e2e CRM test now fills the popup, and opens Edit before renaming (editing moved to a popup on 2026-11-15). Evidence: component tests for creating from the popup and opening from /customers/new; all 554 tests pass. Not seen in the browser (signed in as a worker).

**2026-11-16 — Customer popups compact (owner request).** The New and Edit customer popups share one compact field set (`customer-fields.tsx`): narrower popup, small labels with "Optional" on the right instead of hint lines, examples as placeholders (Username shows the name it will default to, WhatsApp "+92 300 1234567"), Type as an Individual / Company switch, Name | Username and Phone | WhatsApp side by side, two-line Notes, tighter header and footer. Evidence: component tests (create with the Company switch and WhatsApp); all tests pass. Not seen in the browser (signed in as a worker).

**2026-11-16 — Loading skeletons match the pages, fast shimmer, faster navigation (owner request).** A shared skeleton kit (`src/components/ui/skeleton.tsx`) with a 0.9s shimmer sweep (`.sk` in globals.css; still for reduced motion) replaces the slow 2s pulse. Skeletons redone or added to match the current pages: the general fallback (page header, search, table card — the shape of the list pages), Dashboard (greeting, four-figure strip, task/attention panels with progress lines), Orders (one-line header with List/Board, tabs, search, ring rows), New order, the order page (Items card with item blocks: avatar, service, link line, ring and four figures, two-line footer), a customer's page, and the Employee page. Each sits next to its page, so Next.js prefetches it and shows it instantly on click. Navigation: a page just visited is kept for 15 seconds (`experimental.staleTimes.dynamic`), so going back is instant (saving still refreshes); the Orders page now loads the worker's tasks and the unread badges in the same parallel batch as everything else, and the order page loads the badges in its batch (the unread query no longer needs the page's orders). Measured in development as Inzmam: Orders 740 → 575 ms, order page 940 → 780 ms, Dashboard ~760 ms (already one batch); about 400 ms of each is the shared layout. Evidence: each skeleton compared side by side with its page in the browser; all tests pass. Detail pages without their own skeleton (service, outsourced worker, Fiverr account, user, role) still show the list-shaped fallback.

**2026-11-16 — Skeletons for the remaining detail and New pages (owner request).** Added to the skeleton kit: a titled section card, a one-column form, a label/value grid and a simple list. New skeletons: service, Fiverr account, user and role pages (header, then their section cards: profile form or details, lists), the outsourced worker page (avatar header, three tiles, workload, rates, earnings, the side card), and the New service / outsourced worker / Fiverr account / user pages (header and the form card). Evidence: rendered in a temporary preview route (removed); built from each page's markup since the signed-in worker can't open those pages; all tests pass.

**2026-11-16 — Server functions next to the database (owner request: "the Orders page is loading slow").** `vercel.json` now pins functions to Seoul (`regions: ["icn1"]`), where the Supabase database is (`ap-northeast-2`). Each page makes several database round trips one after another; measured from here each takes ~165 ms, and from Vercel's default region (Washington) it was similar, so pages spent most of their time waiting on the database. From Seoul each trip is a few ms. Takes effect on the next deploy. The loading skeletons add no delay (no timers); they only cover the server's work. Documented in DEPLOYMENT.md §2.

**2026-11-16 — Home page editorial redesign (owner brief).** `src/app/marketing-home.tsx` rebuilt in a high-contrast editorial style: deep ink sections with the logo's emerald, a light services/audience section and a light process "container break", uppercase Plus Jakarta Sans headlines with Inter body text (self-hosted with `next/font`; the old Google Fonts `<link>` was blocked by the CSP and never loaded). Sections: top bar (brand mark, links, "Remote-first · Worldwide" badge), asymmetric hero over drifting SVG light ribbons, "Six services. One standard." bento cards that open their details in place (after the card's row; keyboard and screen-reader labelled), a four-card audience row with Creators raised, the market comparison as a hairline list, the four steps plus the pre-handover checklist in a light rounded container, accordion FAQ, the closing call to action with the inquiry form and contact details, and a footer with a full-width GROW XENO wordmark. Motion: headline words rise out of masks and cards/rows stagger in on scroll (one IntersectionObserver, CSS transitions; none for reduced motion; everything shown without JavaScript). All copy, the six services, the inquiry form and the Settings-driven contact details are unchanged. Evidence: checked in the browser at 1440 px and 375 px (no horizontal overflow, headings fit, fonts load, no console errors); all tests pass.

**2026-11-16 — Home page: premium agency redesign with 3D and scroll choreography (owner brief).** Rebuilt `src/app/marketing-home.tsx` on a new design system (`.gxo` tokens in globals.css: charcoal surfaces in four elevations, warm white type, one orange accent, three shadow depths, set radii; Inter Tight display, Instrument Serif italic emphasis, Inter body, all self-hosted). New dependencies: three, @react-three/fiber, @react-three/drei, gsap, @gsap/react. Hero: a real three.js scene (`src/components/marketing/hero-scene.tsx`): graphite columns rising along an arc with clearcoat reflections, an orange growth line that draws itself with a light travelling along it, a chrome ring and an orange sphere floating, key light with shadow maps, orange rim light, contact shadows, fog and sparkles, reflections from in-scene light panels (no HDR download: the CSP allows only this origin). Mouse moves the camera and sculpture; scroll turns and lowers it. Lazy-loaded with next/dynamic (ssr false) after first paint, paused off screen, simplified on screens under 1024px (fewer columns, no shadow maps, lower resolution), still under reduced motion. Floating interface panels (channel performance, monetization status, verified chip) use the services' real targets and drift with the pointer and separate in depth on scroll. Motion (GSAP + ScrollTrigger via useGSAP, all inside matchMedia so prefers-reduced-motion gets a still page): masked word reveals on headings, a CSS-only opening curtain, a hide-on-scroll nav with a full-screen mobile menu, services pinned on large screens so scrolling steps through the six (clicking jumps to one; "Get a quote" pre-selects it in the form), four distinct audience compositions with 3D tilt and clip/zoom reveals, a recessed market panel against a raised Grow Xeno panel that rises while its rows light up, a pinned horizontal process timeline with oversized numbers and a drawing line (vertical on small screens), a pre-handover inspection report whose checks pass on scroll and end in a stamp, magnetic buttons and a cursor ring on fine pointers. Content, the inquiry form (submitInquiryAction), Settings-driven contact details and SEO metadata unchanged; copy lives in `src/components/marketing/content.ts`. Evidence: every section inspected in the browser at 1440px; phone layout checked by measurement at 390px (no horizontal overflow, headings fit, panels don't overlap, no pins); typecheck, lint and all tests pass. The browser pane could not paint the phone view (it reported the page hidden), so phone visuals are verified by measurement, not screenshot.

**2026-11-16 — Brand palette correction and services bento (owner request).** The orange accent is gone from the whole home page: tokens now follow the official logo palette (`#050706` background, `#0D110F` secondary, `#151A18` cards, `#08E52F` electric green, `#00B95B` emerald, `#C7C8CC` metallic silver, `#F4F5F4` / `#A0A8A2` text, `#29312C` borders), with a `gx-metal` silver lettering utility for selected headings and an emerald tint in the deepest shadow. Buttons are electric green with dark text and a rising emerald fill on hover. The 3D hero now uses brushed-silver columns and a chrome-silver ring, an electric-green growth line and sphere, emerald rim and fill lights, a dark reflective floor (MeshReflectorMaterial, large screens only), and silver plus green sparkles; the audience illustrations, panels, form, footer, cursor, curtain and stamp use the same palette. Services are now a bento of six illustrated cards modelled on the owner's reference (YouTube and TikTok wide, AdSense and Website & App Design tall, Social Media Marketing and Shopify between them), each with its own code-drawn illustration; "Learn more" expands a card to the full width with summary, metrics, inclusions, audience, outcome and "Get a quote", while the others reflow into a compact row (GSAP Flip, Escape or "Back to all services" closes). Phones stack the cards and open them in place. Evidence: desktop bento and an expand checked in the browser; phone checked by measurement (single column, no overflow, headings fit); no orange colour left in computed styles; typecheck, lint, tests and production build pass.

**2026-11-16 — Animated logo loader replaces every spinner (owner request).** New `GrowXenoLoader` (`src/components/brand/grow-xeno-loader.tsx`, styles under `.gx-loader` in globals.css): the Grow Xeno monogram built from the exact paths of `public/brand/gx-symbol.svg`. Each ~3s loop starts as a green dot at the arrow's base, the letterforms draw themselves as outlines, the arrow shoots from the dot through the monogram to its tip with a bright head, then the logo fills, a light sweeps across and the arrow glows before it fades back. xs and sm (20/28px) play a short version (dot and arrow through the already-drawn logo). Sizes xs 20, sm 28, md 48, lg 72, xl 100 (square box, no layout shift); `variant` default (original graphite, light surfaces), light (silver, dark or filled surfaces), dark (monochrome, bright tinted surfaces); `speed`; `label` (empty = decorative). Only stroke-dashoffset, transform and opacity animate; reduced motion shows the finished logo with a slow fade. Replaced every lucide `Loader2` spinner and the two spinning refresh icons: edit profile, create order, system settings, accept items, complete task (both buttons), reject task, worker task accept/complete, load more, YouTube lookup, YouTube stats refresh, the Message worker dialog (centred md loader) and the item updates sheet (centred md loader, plus its three send buttons). The home page curtain now shows only the xl loader (one loop at double speed) on the page background, with no wordmark or bar. Loading logic is unchanged. The route-level skeletons stay (they match each page, per the earlier owner request). Evidence: component test (`tests/component/grow-xeno-loader.test.tsx`: labels, sizes, modes, speed, unique ids, exact paths); home splash checked in the browser (logo only, animations running); app screens not seen in the browser (no signed-in session after the data reset); all tests and the build pass.

**2026-11-16 — Sign-in pages in the brand design (owner request).** The shared signed-out frame (`src/components/auth/auth-shell.tsx`) now uses the home page's design system (`.gxo` tokens: black and graphite, electric green, metallic silver; Inter Tight / Instrument Serif / Inter via the new `src/app/(auth)/layout.tsx`). Large screens: a brand panel (silver monogram under emerald light, "Your workspace, all in one place." with the same three highlights, a green growth line, grid and grain) beside a raised graphite card with a green top edge; phones show the monogram above the card. New shared pieces: `AuthField` (light label, hint, red-300 errors, an optional link in the label row), dark green-focus field style, an electric-green pill submit button that shows the logo loader while working (`AuthSubmitLabel`), ghost button, alert and link styles. Login: "Forgot password?" moved beside the Password label, show/hide password added. Forgot password: green confirmation with a mail icon. Set password: strength meter, checklist, expired-link card and email chip recoloured for the dark card. Account inactive now uses the same frame. Actions, validation and redirects unchanged. Evidence: login (with empty-submit errors) and forgot password checked in the browser at 1440px and 390px (no overflow); set password not seen (needs an email link); typecheck, lint and tests pass.

**2026-11-16 — Services bento slides in (owner request).** Each service card now enters as it scrolls into view: on large screens from its side of the grid (YouTube and AdSense from the left, TikTok and Website & App Design from the right, Social Media Marketing and Shopify from below) with a slight 3D turn, staggered across a row; on phones from below. Its contents follow in sequence: the illustration's layers, then the number, title, description and "Learn more". Once per card, still under reduced motion, and the inline styles are cleared afterwards so the expand animation starts clean. Evidence: entrance observed in the browser at 1440px (cards mid-slide from opposite sides, text following, styles cleared after); typecheck, lint and tests pass.

**2026-11-16 — Sign-in pages, second pass (owner: "plain and AI generated").** Replaced the template look (split panel with an icon bullet list, boxed form card) with the home page's identity. Left panel (`src/components/auth/auth-scene.tsx`): the hero's real three.js growth sculpture, with the three workspace highlights as glass panels floating over it at different depths and drifting with the pointer, and "Your workspace, all in one place." set large at the bottom (serif line in metallic silver). three.js loads only on large screens, after first paint; still under reduced motion. Right column: no card; "Back to website" at the top, a large "Welcome back" under a Business Manager eyebrow, deeper 54px fields with mail and lock icons that turn green on focus, a green pill button with an arrow (logo loader while working), and help text plus © anchored at the bottom; the column and headline rise in on load. Same frame for forgot password, set password and account inactive. Actions, validation and redirects unchanged. Evidence: login checked in the browser at 1440px (scene, panels, headline, form) and 390px (no overflow, no 3D loaded); typecheck, lint and tests pass.

**2026-11-16 — Smoother scrolling over the 3D hero (owner: "stutters when scrolling").** Removed the per-frame work that scales with the GPU rather than the content: no shadow-map pass (the columns are grounded by contact shadows baked once), reflection render target 512 → 256 px with a lighter blur, environment map 256 → 128, pixel density 2 → 1.5 on large screens (1.25 on phones) and a one-way step down to 1 if frames slip (drei PerformanceMonitor). Removed compositing over the live canvas: the CSS mask that feathered the scene's edges (recomposited on every scroll frame while scroll animations move it) became painted page-colour fades, and the backdrop blur on the three hero panels and on the scrolled nav bar (re-blurred the moving canvas every frame) became solid surfaces; same on the sign-in panels. Look unchanged apart from the blur. Evidence: scroll frame timing in the browser at 1440px was ~60 fps both before and after on this machine (the stutter did not reproduce here), so the improvement is in GPU work per frame, not yet confirmed on the owner's device; typecheck, lint and tests pass.

**2026-11-16 — Smooth scrolling and a glass-ball cursor (owner request).** Home page scrolling is now momentum-smoothed with Lenis (new dependency `lenis`), driven by GSAP's ticker so ScrollTrigger pins and scrubs follow the smoothed position; wheel and trackpad only (touch keeps native scrolling), off for reduced motion; in-page anchor links scroll smoothly and stop 80px clear of the sticky nav; the mobile menu pauses it; the services expand scrolls through it (`useSmoothScroll`, `scrollToY`, `getSmoothScroll` in `src/components/marketing/motion.tsx`). The trailing cursor circle became a 3D glass ball (`GlassCursor`): a clear body that slightly refracts what is behind it, a silver rim, an emerald inner glow, a soft shadow and a fixed specular highlight; it stretches along its direction of travel and springs back, swells with a green rim over clickable things and squishes on press. Fine pointers only; the system cursor stays. Evidence: Lenis attached and the cursor rendered in the browser at 1440px; motion itself not observed (the browser window was covered, so the page did not draw); typecheck, lint and tests pass.

**2026-11-17 — Public site and management app on separate domains (owner request).** One Next.js app and one Vercel project serve `growxeno.com` (public homepage only) and `app.growxeno.com` (the management app, dashboard at `/`). Rules in `src/lib/routing/hosts.ts`, applied by `src/proxy.ts` from the Host header: on the site host `/` and `/api/*` are served and every other path gets a temporary (307) redirect to the same path and query on the app host (old links, emailed `/auth/callback` links); the site host skips the session check. On the app host `/` is rewritten to the existing dashboard route (address bar stays `/`), `/dashboard` redirects (307) to `/`, signed-out visitors go to `/login` (with `?next=` except for the dashboard), signed-in visitors on `/login` go to `/`, and every response carries `X-Robots-Tag: noindex, nofollow`. The split switches on with the new `NEXT_PUBLIC_SITE_URL`; unset, routing is exactly as before ("combined"). Dashboard links, the after-login redirect, auth callback fallback, sign-out route, forbidden/404/daily-stats links and the order notification link use `DASHBOARD_PATH` ("/" with the split, "/dashboard" without); the sign-in pages' home links use `SITE_HOME`. The session cookie now drops any `domain` so it stays host-only (never sent to `growxeno.com`); HttpOnly/SameSite=Lax/Secure unchanged. The homepage declares `https://growxeno.com/` as canonical when the split is on. No registration route exists (public sign-up is off by design) and the homepage had no login link, so neither was added. Owner setup (domain, CNAME, two env vars, Supabase URLs) is in DEPLOYMENT.md §2b. Evidence: 16 routing-rule unit tests and a host-only cookie test; with the split on locally (`localhost:3000` as site, `app.localhost:3000` as app), checked over HTTP and in the browser: homepage served with canonical and indexable robots; `/login`, `/orders?open=…`, `/dashboard`, `/auth/callback?…` on the site host redirect (307) to the app with query; `/api/cron` and static assets served on both hosts; app `/` and `/orders` send signed-out visitors to login (with `next`); app `/dashboard` → `/`; app pages carry noindex; sign-in page home links point at the site. Signed-in flows (dashboard at `/`, login → `/`, logout) are covered by the rule tests only: no test credentials exist after the data reset.

**2026-11-17 — Social media service reworded and redrawn (owner request).** The fourth service is now "Social Media Management" (content calendar and post design, scheduling and posting, community management, paid campaigns on Meta and LinkedIn, profile optimisation, monthly report) instead of the SMM-panel own/rent/resell offer; the page description follows. Its illustration replaces the radar with a post card orbited by Instagram, Facebook, LinkedIn, X, Threads and Pinterest glyphs (silver, green and drifting along their orbits on hover, gently floating otherwise, still under reduced motion), with "♥ 2.4k" and "+312 followers" badges. Evidence: card, expanded view and phone width checked in the browser; typecheck, lint and tests pass.

**2026-11-17 — Reads survive a dropped database connection.** After a network drop the connection pool could hand out a socket the server had already closed, so the next page failed with P1017 "Server has closed the connection" (seen on Employees, from the session lookup every page runs). Model reads (find*, count, aggregate, groupBy) that fail with P1017 or P1001 now run once more on a fresh connection after 150 ms (`src/lib/db/retry.ts`, applied in `src/lib/db/prisma.ts`); writes are never repeated, since one cut off mid-flight may already have been applied. Evidence: `tests/unit/db-retry.test.ts` (retry once, give up after a second failure, no write repeated, ordinary errors untouched); typecheck, lint and unit tests pass; dev server restarted clean.

**2026-11-17 — Home page nav lands on the section, and resizing no longer crashes it (owner request).** Nav links stopped 160 px below the screen top (the sections' 80 px scroll margin plus Lenis's own -80 px offset) on top of ~160 px of section padding, so headings sat ~350 px down. Now one value, `--gx-anchor` (`calc(6.75rem - var(--gx-section))`), is the sections' scroll margin and Lenis adds nothing: on desktop the section edge lands ~50 px above the screen and every heading ~145 px down, just under the nav; on phones the heading lands at the same height. Also fixed: crossing the desktop/phone breakpoint (resizing, rotating a tablet) crashed the page into "Something broke", because run-once reveal triggers (`once: true`) killed themselves during GSAP's refresh and shortened the trigger list it was walking; they now stay registered and only play forward (`toggleActions: "play none none none"`), which looks the same. Evidence: measured in the browser at 1440×900 by clicking each nav link (Services, Why us, Process, FAQ, Contact: section top -50 px, heading 145–149 px; Process 213 px) and at 375×812 through the phone menu (heading 145 px); three breakpoint crossings with no error and no hidden cards or headings.

**2026-11-17 — Backlinks & Guest Posts service (owner request).** A seventh service card: guest posts and contextual backlinks on vetted, indexed sites in the client's niche, with a live-link report for every placement (copy in `src/components/marketing/content.ts`, adjustable). It spans the full width beneath the bento (text left, illustration right; stacked on phones). The illustration is a publisher article whose highlighted "your keyword" link runs on a green thread to "yoursite.com", whose authority (52 → 61) and referring domains (+38) climb; in narrow spaces (the opened card's panel, phones) the pages stack and the thread runs down (container queries). With a card open, the other six line up in two rows of three. The heading now reads "Seven services", the hero sentence and page description name the service, and the contact form lists it automatically. Evidence: wide card, expanded view and 375 px phone checked in the browser (no sideways overflow; art boxes measured inside the frame); typecheck, lint and tests pass.

**2026-11-17 — Services bento: smaller cards, three even rows (owner request).** Large screens now lay the seven cards out 2 / 3 / 2 with no tall cards: YouTube (7 of 12 columns) and TikTok (5); AdSense, Social Media Management and Website & App Design (4 each); Shopify (4) and Backlinks & Guest Posts (8, text beside its illustration). Cards are smaller when closed (titles, padding, summary size and illustration heights reduced), and the grid went from 1,781 px to 1,204 px tall at 1440 px wide. Cards slide in from their own side (left column from the left, right from the right). Opening a card still spans the full width with the other six in two rows of three; tablets use two columns, phones one. Evidence: measured and screenshotted at 1440 px (rows, an opened card), 768 px (two columns, no sideways overflow); typecheck, lint and tests pass.

**2026-11-17 — Services as a real bento, on phones too (owner request: "feels simple", "one per row" on mobile).** Replaces the 2 / 3 / 2 rows above. Large screens (12 columns): YouTube wide (6) beside TikTok and AdSense as tall tiles (3 each, two rows); Social Media Management and Website & App Design as small tiles beneath YouTube; Shopify small beside Backlinks & Guest Posts wide (9). Phones and tablets keep a two-column bento instead of a single column: YouTube across the top, TikTok tall beside AdSense and Social Media, Website and Shopify side by side, Backlinks across the bottom. Small and tall tiles show the illustration above the title, with a round arrow button in the corner that opens the details; the short line appears from tablet width and tall tiles show the full summary on large screens; YouTube and Backlinks keep the summary and "Learn more". Illustrations on small tiles are scaled to fit. Opening a tile still spans the full width with the others in rows of three (full-width rows on phones). Grid height at 1440 px: 865 px (was 1,781 px before today's rework). Evidence: measured and screenshotted at 1440 px (layout, illustrations above titles, an opened tile) and 375 px (two-column bento, a tile opened from its corner button, no sideways overflow, no error); typecheck and lint pass.

**2026-11-17 — An outsourced worker's own team ("My team") (owner request).** An outsourced worker can now keep track of the people they hand work to. Team members are names with an optional WhatsApp number; they don't sign in. On the Orders page, each accepted task has a **Team** popup (from its ⋯ menu, the task details menu, or a people-count chip on the row): a split bar of what the task asks for, coloured per person, with "N people · X of Y assigned". Each person's part shows its amount, progress (editable), a Processing or Done pill, how long it has taken, Mark done or Reopen, a WhatsApp button with a prefilled message of their part, and Remove. "Assign to team member" picks a member (or adds a new one in place), prefills what's left, and takes an optional note; afterwards a "Send on WhatsApp" button appears. Two statuses only: a part is Processing as soon as it's assigned and Done when the worker marks it (finish time stamped; marking done fills its progress). The one new page, **My team** (`/team`, shown only to outsourced workers), lists members with "N processing · N done" and a WhatsApp link. Adding or editing a member (with deactivate or reactivate) and viewing a member's work (Mark done or Reopen per part) happen in popups. Private to the worker: no permission key, everything scoped to `actor.outsourcedWorkerId` and to items assigned to them, no audit rows, no admin screen; their split is deleted when an item is reassigned or rejected (`clearTeamShares` in the orders service). The amount may not exceed what's left of the task; the item's own status and count are unchanged. Tables `team_members` and `team_shares` (RLS enabled; migration `20261117120000_worker_team`, applied). Evidence: `tests/unit/team-rules.test.ts` (split limits, remainder, progress clamping, statuses, durations, WhatsApp message), `tests/unit/team-service.test.ts` (scoping to the worker's own members and tasks, over-allocation refused, mark done, cleanup), `tests/component/team.test.tsx` (Team popup and My team page); typecheck, lint and the full test suite pass. Checked in the browser with a throwaway External Worker (scripts/e2e-external-worker-fixture.ts, deleted afterwards): added a member on My team, assigned two people to a task from its Team popup (one added in place), the prefilled WhatsApp message, marked one part done, and the member popup showing it with its time.

**2026-11-17 — Amount per person on tasks without a count (owner request).** The Team popup's amount field now shows on every task. On a task with a count it stays required, prefilled with what's left and capped at it. On a task without one (a website, say) it is optional with no ceiling ("Amount (optional)"), so the worker can still note how many each person got (e.g. 5 pages) and track their progress against it; the caption adds "· N given out" and the WhatsApp message says "Your part: 5". Evidence: `tests/unit/team-rules.test.ts` (optional amount, no ceiling, invalid values refused, message) and `tests/component/team.test.tsx` (assigning with and without an amount); typecheck and lint pass.

**2026-11-17 — Team popup: header, dates, repeat parts, privacy notice (owner request).** The popup is compact (one row per part with icon actions, the assign controls in one footer row, the note behind "Add note"). Its header leads with the service's own name ("Subscribers") and the category logo instead of "YouTube Growth · Subscribers". Each part shows when it was assigned and, once done, when it was completed and how long it took (also in the member popup on My team). A member can take several parts of the same task: the one-part-per-member rule is gone (migration `20261117140000_team_share_repeat`, applied: the unique index on order item + member became a plain index); the summary reads "1 person · 2 parts" and the row chip counts people. The WhatsApp message to a member has no heading line, only the link, their part and the note. A "Private to you. Admins can't see your team, their numbers or how you split tasks." notice sits in the popup and on My team. Evidence: `tests/component/team.test.tsx` (header, dates, picking the same person again, notice), `tests/unit/team-rules.test.ts`; typecheck and lint pass; checked in the browser.

**2026-11-18 — Adding an outsourced worker is a popup (owner request: "too flat").** "New worker" on the Outsourced Workers list opens a popup instead of the plain /outsourced-workers/new page: an icon header with a short explanation; name; a Contact group (email and phone side by side, WhatsApp number with "Same as phone"), each field with an icon; "Send new tasks by" as four cards (Both, Email, WhatsApp, Don't send) with a warning once a name is entered if the chosen channel has no email or number; optional notes; Cancel and Add worker in a footer bar. On phones it is a bottom sheet. On success it opens the worker's page as before. The old /outsourced-workers/new address redirects to /outsourced-workers?new=1, which opens the popup (so old links and the e2e flows still work). Evidence: `tests/component/add-worker-dialog.test.tsx`; typecheck and lint pass; checked in the browser at 1280 px and 360 px.

**2026-11-18 — Bad links show "not found", never a 500 (owner report).** A malformed record id in the address (e.g. `/customers/cb66…985sd`) made Postgres reject the query and the page crashed with a 500. Every record page (orders, customers, employees, outsourced workers, Fiverr accounts, services, roles, users) now checks the id with `isUuid` (`src/lib/validation/url-params.ts`) and shows the in-app "not found" card for anything else. Inside the app that card is now a light one in the app's style naming the record ("This order doesn't exist", Back to orders, Dashboard) (`src/app/(app)/not-found.tsx`); the dark full-screen page stays for visitors outside the app. Query strings that a page validated with a throwing `parse` (customers, services, users, orders, daily statistics, the finance pages and the reports' date range) now go through `parseQuery`, which drops a value that doesn't fit (e.g. `?range=abc`, `?page=x`) instead of crashing. Evidence: `tests/unit/url-params.test.ts`, `tests/component/in-app-not-found.test.tsx`; typecheck and lint pass; checked `/customers/…sd` and `/finance?range=abc` in the browser.

**2026-11-18 — New order: Fiverr by default, compact form (owner request).** The source starts on Fiverr, with the account preselected when there is only one, or the one used last on this device (browser storage, a convenience only). With no Fiverr account set up yet it starts on External and the Fiverr choice offers "Add a Fiverr account". Order details are tighter: source, Fiverr account and "Fiverr order #" (Reference for External) on one row on wide screens, then customer, then price and deadline; helper lines removed except where they matter; notes behind "+ Add notes"; shorter section headers and padding. The e2e flows that create external orders now pick External first. Evidence: `tests/component/create-order-source.test.tsx` (Fiverr default with the only account, remembered account, External without accounts); typecheck and lint pass; checked at 1366 px and 375 px.

**2026-11-18 — Mark an order item's worker pay as paid (owner request).** On the order page, an assigned item with worker pay has "Mark worker paid" (and "Mark worker not paid" to undo) in its ⋯ menu, for people with `finance.worker_payments.manage`. A paid item shows a green "Paid" badge next to its pay; the worker sees "Paid 250.00 PKR" instead of "You earn…" on the order page and on their task list. Per the owner's choice it is a flag only (`OrderItem.workerPaidAt` / `workerPaidById`, migration `20261118120000_item_worker_paid`, applied): the item's pay is left out of the worker's Earned / Awaiting / In progress / Outstanding (`getWorkerEarnings`), and no worker-payment record is created. Order cost and profit are unchanged. Reassigning the item or the worker rejecting it clears the mark. Each change is logged in the order's activity and the audit log. Evidence: `tests/unit/item-worker-paid.test.ts`; API doc test; typecheck and lint pass. Not clicked through in the browser: the database has no assigned items with pay at the moment.

**2026-11-18 — Order date editable; delivery date labelled (owner request: "created at should be editable… a few orders are extended").** Orders take an optional order date (`orderedAt` in the order input, stored as `Order.createdAt`, validated as a date not in the future). The New order form has an optional "Order date" (empty = now) beside the deadline; the Edit order form shows "Order date" and "Delivery date (deadline)" side by side, the latter hinting that an extension is changed there (it already moved the items' worker deadlines with it). Evidence: typecheck and lint pass; `tests/component/create-order-source.test.tsx` still passes; New order form checked in the browser.

**2026-11-18 — "Started at" editable on an item (owner request).** The Edit item popup shows Started at beside the target and current counts for counted services; the item update takes an optional `startingCount` (whole number, not above the target). Evidence: typecheck and lint pass; used by the Alina import to record a finished part (25 → 225).

**2026-11-18 — Alina sheet imported (owner-confirmed list).** 18 Fiverr orders (#4–#21) on the Alina account with 29 items, imported through the order service (customers created by Fiverr username, worker DBZ added, items assigned and set to Processing, one part marked Done). Orders #5 and #6 have no delivery date, so their items could not be assigned. YouTube's live counts were read in after import, so several items show a current count different from the sheet.

**2026-11-19 — Profile page (owner request).** "Profile" in the user menu opens /profile for every signed-in user: a header with their initials, name, email and roles; Change password (current, new and confirm, at least 12 characters, with show/hide; the current password is checked before the change and the change is audited); and, for outsourced workers only, Payment details, a single text field (up to 500 characters) saved to `OutsourcedWorker.paymentDetails` (migration `20261119100000_worker_payment_details`, applied). Admins see it as "Payment details" in the worker's Contact & notes card. Evidence: `tests/component/profile-forms.test.tsx`; API doc test; typecheck and lint pass. Not viewed in the browser (the pane was signed out).

**2026-12-25 — Orders filters simplified (owner request).** The Overdue, Due today, Due this week and Has links chips are gone, as are the Customer, "Link / domain contains" and "Sort by" filters. The filter and clear icons sit inside the search box; the panel holds Source as tabs, Worker requests, Fiverr account, Category, Service (grouped by category and narrowed by it), Employee and Outsourced worker. There is no Assignment filter; the dashboard's `assigned=0` link shows an "Unassigned" pill. Phones have a sort button: default, order date newest/oldest, deadline soonest/latest. The dashboard's `overdue` and `dueThisWeek` links still work and show a removable pill. The Items view shows only the Outsourced worker filter, the one it applies. Evidence: `tests/component/orders-mobile.test.tsx`; typecheck passes; checked in the browser at 375, 994 and 1440 px.

**2026-12-25 — Extra item links removed (owner request).** The order page's "Links" menu, the worker's "Other links", their two server actions, link search (orders page and Ctrl+K) and the `order_item_links` table (migration `20261225120000_drop_order_item_links`; 0 rows) are gone. An item's one link (`channel_link`) is unchanged. `orders.files.upload` is kept for the unbuilt file upload and currently gates nothing.

**2026-12-28 — Items tab status and actions; daily auto-complete (owner request).** No schema change. The Items tab's Status column shows what the order page shows (status, Delivery accepted / Awaiting acceptance, unread updates, Can't continue, Screenshots requested), and each row's menu offers the order page's item actions (`useItemActions`, shared by both). The end-of-day YouTube reading (`?dayEnd=1`) marks an item Done and accepts its delivery once the count reaches its target, for Pending, Processing and Refill items, and accepts Done ones still waiting; counts YouTube doesn't report (watch hours, other platforms) are untouched (`completeDeliveredItem`). The item's updates and the order's Activity say "Marked completed automatically". Evidence: `tests/unit/item-auto-complete.test.ts`, `tests/component/order-items-columns.test.tsx`. The cron itself runs only on Vercel and wasn't run.

**2026-12-28 — Stop an outsourced worker and reassign the rest (owner request).** No schema change. An open item with an outsourced worker offers "Stop and reassign rest" (order page and Items tab; needs `orders.assign` and `orders.create`): the same split as answering "Can't continue" (`reassignRemainder`, now with or without a request). The dialog reads the latest YouTube count first, and refuses when the target is already reached. Evidence: `tests/unit/reassign-remainder.test.ts`, `tests/component/order-items-columns.test.tsx`.

**2026-12-28 — Receipts, paying by task, and worker credit (owner request).** A worker payment takes up to 4 receipt screenshots (private `payment-receipts` bucket). A payment to an outsourced worker is a lump sum (pays ready, unpaid tasks oldest first; one that doesn't fit is skipped) or picked tasks (unfinished ones allowed, as an advance). A task is paid in full or not at all; money left over is the worker's credit and is used first next time. Price changes, reassignment, rejection, deletion and "Mark worker not paid" return money to credit (`src/lib/finance/settlement.ts`). Migration `20261228120000_worker_payment_allocations`, applied. Design and rules: `docs/WORKER_PAYMENTS_PLAN.md`. Evidence: `tests/unit/worker-payments.test.ts`, `item-worker-paid.test.ts`, `tests/component/pay-worker-dialog.test.tsx`; the rules run against the real database inside a rolled-back transaction; typecheck and lint pass; dialog and Payments tab checked in the browser at desktop and 375 px. **Not done:** no real payment recorded, e2e not run, the dashboard rows and the "How was the worker paid?" prompt not seen on screen.

**2026-12-28 — Workers see their own payments (owner request).** No schema change. An outsourced worker's dashboard has "Your payments": date, amount, reference, the tasks each one covered, credit left and receipt screenshots. Notes and who recorded it are not shown, and the payment dialog says what the worker will see. A receipt opens only for the team with `finance.worker_payments.view` or the worker who was paid. Internal staff don't get the list. Evidence: `tests/unit/payment-receipt-route.test.ts`, `tests/component/own-payments.test.tsx`; typecheck and lint pass; layout checked with sample rows. Not viewed signed in as a worker.

**2026-12-29 — Items export filters and columns; sign-out feedback (owner request).** No schema change. "Export items" has the Items view's filters (search, status, outsourced worker, and paid/unpaid for those who see costs) and its column picker, started from what is on screen; changes there don't touch the page. Preview, Copy and Excel follow both. Sign out shows a loader until the sign-in page replaces it. Evidence: `tests/component/export-items.test.tsx`, `tests/unit/export-items-action.test.ts`, `tests/component/user-menu.test.tsx`; all tests, typecheck and build pass; popup checked at 375 px. Copy and the Excel file weren't tried in the app. Later that day: the popup got a close button that stays in view, and the Orders header's "New order" is hidden on phones, where the round + button does it.

**2026-12-29 — Customers list filters (owner request).** Filters on orders (active, none active, repeat, no orders), last order, created date (quick choices or any From–To range on a calendar, `src/components/filters/date-range-pill.tsx`), type and contact details, held in the URL; "Created" column while that filter is on. "Active" is the same set as the open count on a customer's page. Rules in `src/lib/customers/filters.ts`, tested in `tests/unit/customer-filters.test.ts`; checked in the browser. Also fixed: on Orders, Clear with a search typed brought the filters back.

**2026-12-31 — Order alerts (owner request).** An order can carry an alert shown at the top of its page until resolved, with history. Creating one asks whether it is internal only or for all, including outsourced workers, who see it on their tasks. One open alert per audience. Migration `20270101120000_order_alerts` (additive), applied 2027-01-02. Orders, Items and the items export can be filtered by open alert (2027-01-02, owner request; team only; `tests/unit/order-alert-filter.test.ts`). Alerts have a level, Info, Warning or Danger (2027-01-02, owner request; migration `20270102120000_order_alert_level`, applied). Not yet deployed. Rules: `docs/ORDERS.md` §19; plan: `docs/ORDER_ALERTS_PLAN.md`.

**2027-01-02 — Category filter as logo tabs (owner request).** On the Orders filters the category dropdown is now a row of tabs showing only each category's image (its first letter when it has none), with the name on hover and for screen readers.

**2027-01-02 — Items view has the Orders filters (owner request).** The Orders and Items views now share one filter panel behind the search box's filter icon (the Items view's worker and pay controls moved into it, with worker pay extra there). The Service filter appears once a category is picked and is cleared when the category changes. Fiverr account is first in the panel, greyed while Source is External. On the Items view, source, Fiverr account and dates match the item's order; category, service, employee and worker requests match the item. The items export carries the page's extra filters, with a Remove link. `tests/unit/order-alert-filter.test.ts`, `tests/component/orders-mobile.test.tsx`.

**2027-01-02 — Order filter panel redesign (owner request).** The panel is compact: no title row, and two lines of controls that grow to fill the width (the count stays on the filter icon; the search box's cross clears everything; the phone sheet keeps Clear all). Source is icon tabs (all, Fiverr, External), category a strip of logos, and the alert level and audience one tinted line under the controls. Fiverr account, Employee and Outsourced worker are dropdowns with initials avatars (`src/components/filters/filter-dropdown.tsx`); Service is a dropdown of tiles, searchable, each with an icon for what it counts and the category logo. The picked text tab is filled indigo, a picked icon tab is outlined, and the alerts switch turns amber while on.
