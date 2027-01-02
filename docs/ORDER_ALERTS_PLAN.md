# Order alerts

**Status: built 2027-01-01. Migrations `20270101120000_order_alerts` and `20270102120000_order_alert_level` applied 2027-01-02. Code not yet committed or deployed. Added after this plan: the list filter and alert levels (Info, Warning, Danger), described in `docs/ORDERS.md` §19.**

## 1. What you asked for

1. Each order has an alert note, shown at the top of `/orders/[id]`.
2. The latest issue goes in it, so we know something needs updating.
3. It has a Resolve button.
4. Once resolved it leaves the top and stays in history.
5. Creating one asks who should see it: **internal only**, or **all**, including outsourced workers.

## 2. How it works

What the team sees:

```
Orders › Customer name

┌───────────────────────────────────────────────────────────────┐
│ ⚠ Needs attention · All                    [Update] [Resolve] │
│ New channel link for item 2. It is in the item note.          │
│ Added by Ahmed · 31 Dec 2026, 14:20 PKT                       │
└───────────────────────────────────────────────────────────────┘
┌───────────────────────────────────────────────────────────────┐
│ ⚠ Needs attention · Internal only          [Update] [Resolve] │
│ Client has not paid the difference yet.                       │
│ Added by Sara · 31 Dec 2026, 15:05 PKT                        │
└───────────────────────────────────────────────────────────────┘

Customer name   120 USD   Due 3 Jan        [Edit] [Alert] [Notes] …
```

What an outsourced worker on the order sees: only the **All** one, with its text and date. No names, buttons or history.

| Step | What happens |
|---|---|
| **Add** | **Alert** button → write the issue → choose who sees it → Save. |
| **Update** | Opens with the current text and audience. Saving puts the new version on top. The old one goes to history as **Replaced**. |
| **Resolve** | A small dialog with an optional "What was done?" line → **Mark resolved**. The banner disappears for everyone. |
| **History** | The **Alert** button lists every past alert: text, audience, who added it and when, then Resolved or Replaced, by whom, when, and the note. The Activity feed also gets a line per step. |

The complete history is the list under the Alert button. The Activity feed only loads the newest 30 entries, so older alerts would drop out of it.

### The "who should see this?" choice

| Choice | Shown under it in the form |
|---|---|
| **Internal only** | "Admins and employees." |
| **All, including outsourced workers** | The names of the workers on this order, each marked **(cannot sign in, will not see it)** where that applies. With nobody assigned: "No worker yet. Whoever is assigned later will see it." Plus: "Workers read this text. Leave out prices, customer details and anything about other workers." |

Nothing is preselected on a new alert, and Save stays off until one is picked.

## 3. Rules

These are the defaults I chose. Change any of them before the build.

| Question | Default |
|---|---|
| How many open alerts per order? | **One internal and one for all.** With a single slot, adding an internal note would wipe the instruction workers are reading. |
| Can a new alert replace another by itself? | No. Only **Update** replaces, and only the alert you opened. A choice whose slot is taken is disabled ("use Update on it"). Update can switch audience only if the other slot is free. |
| Which workers see an **All** alert? | Those with at least one item on the order that is not cancelled, including someone assigned after it was written. |
| Who counts as internal? | Accounts with `orders.view.all` or `orders.edit` that are **not** linked to an outsourced worker. |
| Who can add, update, resolve? | Internal accounts with `orders.comment` **and** `orders.view.all`. With the default roles: Super Admin, Admin, Employee. No new permission, no seed run. |
| Do workers see history, names or the resolve note? | No. |
| Are workers notified? | No. They see it when they open the app. |
| Can it block delivery or change status? | No. It is a reminder only. |
| Which orders? | Any status, including delivered and cancelled. |
| Editing or deleting history? | Neither. A typo is fixed with Update. |
| Length | 500 characters, plain text, line breaks kept. Resolve note 300. |

## 4. Where it shows

Outsourced workers mostly work from their task list, not the order page, so an **All** alert has to appear there too.

| Screen | Team | Outsourced worker |
|---|---|---|
| Order page `/orders/[id]` | Both banners | **All** banner |
| Worker task list on `/orders` | — | Line on each of their tasks for that order |
| Task popup, including the one an accept link opens | — | The alert above the task details |
| Dashboard "Your tasks" | — | ⚠ and the first line on the task |
| Orders list and customer page | ⚠ beside the customer name, text on hover | — |

Cancelled tasks show nothing. A finished task shows it in the **Completed** tab and on the order page. If finished work needs redoing, use Refill as today, which brings the task back to "To do".

## 5. Data

One new table. Nothing existing changes.

```prisma
enum OrderAlertAudience {
  INTERNAL
  ALL

  @@map("order_alert_audience")
}

enum OrderAlertCloseReason {
  RESOLVED
  REPLACED

  @@map("order_alert_close_reason")
}

model OrderAlert {
  id      String @id @default(uuid()) @db.Uuid
  orderId String @map("order_id") @db.Uuid
  order   Order  @relation(fields: [orderId], references: [id], onDelete: Cascade, onUpdate: Cascade)
  /// Equals orderId while open, null once closed.
  openOrderId String? @map("open_order_id") @db.Uuid

  /// No default: every write has to choose.
  audience       OrderAlertAudience
  body           String   @db.VarChar(500)
  createdById    String?  @map("created_by_id") @db.Uuid
  createdByLabel String   @map("created_by_label") @db.VarChar(200)
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz(6)

  closedAt       DateTime?              @map("closed_at") @db.Timestamptz(6)
  closeReason    OrderAlertCloseReason? @map("close_reason")
  closedById     String?                @map("closed_by_id") @db.Uuid
  closedByLabel  String?                @map("closed_by_label") @db.VarChar(200)
  resolutionNote String?                @map("resolution_note") @db.VarChar(300)

  @@unique([openOrderId, audience])
  @@index([orderId, createdAt])
  @@map("order_alerts")
}
```

`Order` gets `alerts OrderAlert[]`.

- Names are stored as id plus label with no user relation (as item updates do), so history survives a removed account.
- The unique pair lets the database refuse a second open alert for the same audience. Closed rows have a null `openOrderId`, so there can be any number. A partial index would need a Prisma preview feature, so it is not used.
- Added by hand in the migration:
  - `CHECK (body ~ '\S')`
  - a `CHECK` that a row is either open (`closed_at` and `close_reason` null, `open_order_id = order_id`) or closed (both set, `open_order_id` null)
  - `ENABLE ROW LEVEL SECURITY`
- Deleting an order deletes its alerts.

## 6. Server

New file `src/lib/orders/alerts.ts`, two actions in `src/lib/orders/actions.ts`.

| Action | Input | Does |
|---|---|---|
| `raiseOrderAlertAction` | `orderId`, `body`, `audience`, `replacesAlertId` (or null) | Add, or update the one named |
| `resolveOrderAlertAction` | `orderId`, `alertId`, `note?` | Close as Resolved |

Both: validate with Zod → `authorizeAction("orders.comment")` → the service checks `orders.view.all` and that the account is not an outsourced worker's → one transaction holding the alert change, the activity line and the audit row → revalidate the order page, the orders list and the dashboard.

Two people working at once, or a tab left open:

| Case | Result |
|---|---|
| Both add an alert for the same audience | The unique pair rejects the second (`P2002`, caught around the transaction) → "There is already an open alert for them. Reload to see it." |
| Update moves an alert into a slot someone just filled | Same rejection. The whole transaction rolls back, so the old alert stays open. |
| Update against an alert already replaced or resolved | Close-where-still-open matches 0 rows → "This alert changed. Reload to see the latest." |
| Resolve twice | "Already resolved or replaced." |
| Resolve an old alert after it was updated | Rejected. The newer one stays open. |
| Double click | Button disabled while saving, and the rules above apply. |

- Updating closes the old row **first**, then inserts, so the unique pair never clashes with itself.
- The dialog remembers the alert id **from when it opened**. A background refresh must not swap it, or the stale check is bypassed.
- A rejected save keeps the typed text in the box.
- Other people see changes when they next load the page. There is no live push.

## 7. Reading and privacy

Everything is filtered on the server, so hidden text never reaches the browser.

| Reader | Rule |
|---|---|
| Order page (`getOrderDetail` → `redactOrderDetail`) | Internal accounts get every alert. A worker with a non-cancelled item gets only open `ALL` rows, reduced to text and date. Anyone else gets none. The function copies the order with `...order`, so a missed line here would send everything to workers. |
| Worker tasks (`listWorkerTasks`) | The query itself selects only open `ALL` alerts, text and date. Internal text is never loaded. Cancelled tasks get none. |
| Orders list (`listOrders` → `order-table-rows.ts`) | Set only for internal accounts. |
| Form's worker names | A small query run only for people who can write alerts. |
| Activity lines | They quote the alert text, so `redactOrderDetail` also drops `order.alert_*` entries for any account that is not internal. Workers already get no activity; this covers an outsourced worker's account that was given wider permissions. |

"Can sign in" means the worker record has a linked user that is active and not waiting on an invite.

What no filter can catch is what someone types into an **All** alert. That is why the form carries the warning.

## 8. Screens

- **Banner** (`order-alert-banner.tsx`): under the breadcrumbs, above the header. Amber, same shape as the "new task" banner. A labelled `<section>`, long links wrap, buttons stack on phones. Nothing renders when there is no open alert.
- **Alert button** (`order-alert-button.tsx`): next to Notes, with a dot while an alert is open. Uses the shared `Modal` as a bottom sheet on phones. Holds the form and the history. People who may only read see no form or buttons.
- **Worker screens:** `worker-tasks-table.tsx` (row and both popups), `toTaskRow` in `orders/page.tsx`, and `TaskItem` in `dashboard/page.tsx`.
- **Activity:** actions `order.alert_raised`, `order.alert_updated`, `order.alert_resolved`, each saying which audience, with an icon in `order-activity.tsx` and a case in `describe-activity.ts`. The pattern must match text with line breaks.

The ⚠ on the orders list is my addition. Say if you do not want it.

## 9. Build order

1. Schema and migration. Apply it (section 11), generate the client, restart the dev server.
2. Service and actions, with unit tests.
3. The visibility rule, queries and activity wording, with tests.
4. Team banner, button and dialog on the order page.
5. Worker banner, task list, popups and dashboard. `alert?` is optional on `WorkerTaskRow`, so existing fixtures stay.
6. Orders list marker. The new field is required on `OrderListRow` (update the fixture in `order-table-rows-source.test.ts`) and optional on `OrdersTableRow`.
7. Docs: `API.md` (a test fails if the actions are missing), `ORDERS.md`, `DATABASE.md`, `SECURITY.md`, `REQUIREMENTS.md`, `AI_CONTEXT.md`.
8. Checks.

## 10. Done when

- [ ] Save is off until an audience is chosen.
- [ ] An internal alert appears nowhere for a worker, not even in the page data.
- [ ] An all alert appears on the worker's order page, task list, both popups and dashboard.
- [ ] A worker whose only items are cancelled, or who is not on the order, sees nothing.
- [ ] Adding or updating an internal alert leaves the all alert in place, and the reverse.
- [ ] The form names a worker who cannot sign in.
- [ ] Resolve removes it for everyone; history shows who, when and the note; Activity has the line.
- [ ] With two tabs open, a stale update or resolve is refused and nothing is overwritten.
- [ ] A worker calling either action is refused.
- [ ] Looks right on a phone and works by keyboard.
- [ ] Deleting an order works with alerts on it.

Tests: new `tests/unit/order-alerts.test.ts` and `tests/component/order-alert.test.tsx`; extend `order-visibility.test.ts`, `describe-activity.test.ts` and `worker-tasks-table.test.tsx`. Run those, typecheck and lint while building, the full suite before pushing. Then a browser pass on a throwaway order, once as the team and once as an outsourced worker.

## 11. Release

There is no separate test database (`AI_CONTEXT.md`), so expect local settings to point at the Supabase project the live app uses. **Applying the migration there changes the live database**, so I will confirm the target and ask before doing it.

1. `pnpm db:migrate:status`: only this migration should be pending.
2. `pnpm db:migrate:deploy`. Not `migrate dev`, which fails on this project's shadow database (`AI_CONTEXT.md`).
3. `pnpm db:generate`, restart the dev server.
4. `pnpm security:audit`.
5. Deploy the code **after** the migration.

The change only adds a table, so the live app keeps working in between. To roll back, revert the code and leave the table.

## 12. Not included

Easy to add later if you want them:

- Notifying the team or workers when an alert is added.
- A "seen" mark from the worker.
- Choosing individual workers instead of all on the order.
- An "orders with an alert" filter or dashboard count.
- Alerts on a single item.
- A warning when delivering an order that still has one.
