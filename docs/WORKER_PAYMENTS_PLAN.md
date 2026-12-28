# Worker payments: receipts, paying by task, and credit

**Status: implemented 2026-12-28, not yet committed or deployed.** No real payment has been recorded; deploy this code before the first one (section 8). Evidence is in `REQUIREMENTS.md`.

## 1. What you asked for

1. Attach a screenshot of the payment receipt to a worker payment.
2. Create a payment in one of two ways:
   - **Lump sum:** enter an amount. Done and accepted tasks that are not paid yet are marked paid, as far as the money reaches.
   - **Pick tasks:** select tasks. The payment is their total.
3. Money left over stays as the worker's **credit** and pays tasks at the next payment.
4. A pay button on the worker's Payments tab.
5. Nothing breaks or shows a wrong figure, and the design has depth.

## 2. What exists today

| Part | Today |
|---|---|
| Payment | A lump sum (`WorkerPayment`). No link to tasks, no file. |
| "Paid" on a task | A flag (`workerPaidAt`) set by hand. No payment behind it. |
| Balance | Ready tasks **not** flagged paid, minus **all** payments. |
| Data (read-only count) | 0 payments recorded. PKR only. 43 tasks (93,305.50) ready and unpaid. 7 more (24,681.50) are done but not accepted. 5 tasks were flagged paid before being accepted. |

**The main trap:** if a payment also flags tasks as paid, today's formula subtracts the money twice: once by dropping the task, once by subtracting the payment. The money model below prevents that.

Because no payments are recorded yet, nothing has to be converted.

## 3. Money model

A new table records which payment paid which task, and how much:

```
worker_payment_allocations: payment_id, order_item_id, amount
```

- A task is **fully paid or not paid**, never part paid.
- One task can use money from two payments (old credit plus new money).
- A task flagged paid with no allocation means **paid outside payments**. Existing flags keep that meaning.

Per worker and per currency (currencies are never mixed):

```
Credit  = all payments − money already applied to tasks
To pay  = ready unpaid tasks − credit        (if negative, show it as credit)
```

With no allocations this is exactly today's formula. Amounts are calculated in whole paisa, not floating point.

**Ready** means: done and accepted, or cancelled with a price (closed with pay).

### How a lump sum is applied
Old credit plus the new amount pays ready tasks, **oldest first**. A task that does not fit is skipped and smaller, newer ones can still be paid. The next payment tries the skipped one first. The leftover becomes credit.

Example: credit 0, payment 1,000; tasks 400, 900, 350. Paid: 400 and 350. Credit: 250. Next payment of 700 makes 950 available and pays the 900. Credit: 50.

## 4. Keeping it right after a payment

A paid task can still change. Each case has one rule:

| What happens | Result |
|---|---|
| Price lowered (edit, cancel with adjusted pay, stop and reassign) | Stays paid. The difference returns to credit. |
| Price raised | Stays paid if credit covers it. Otherwise unpaid, the money returns to credit, and "To pay" shows the difference. |
| Reassigned or rejected | Money returns to the old worker's credit. The task is unpaid for the new one. |
| Task or order deleted | Money returns to credit. |
| "Mark worker not paid" | Money returns to credit. The confirmation says so. |
| Sent to refill, or done again | Stays paid. Status never moves money. |
| "Mark worker paid" while the worker has credit | You choose **Use credit** or **Paid separately**. Never both. |

Payments:

- **Edit:** date, reference, notes and receipt are always editable. The amount cannot go below what is already applied to tasks. Worker and currency are locked while it covers tasks.
- **Delete:** its tasks become unpaid again. The confirmation lists them first. Its receipt files are removed.

## 5. Screens

### Add payment (one dialog, used in both places)
Opened from Finance > Worker Payments, and from the worker's Payments tab with the worker already chosen.

- **Balance strip:** To pay, Credit, ready tasks.
- **Worker's payment details**, so you can send the money.
- **Switch:** Lump sum | Pick tasks.
- **Lump sum:** amount, then a live list of the tasks it will pay and the credit that will be left.
- **Pick tasks:** checklist with a running total: selected, minus credit used, equals amount to send. Unfinished tasks sit in a separate, closed group marked "Advance".
- **Receipt:** paste (Ctrl+V), drag and drop, choose a file, or camera on a phone. Up to 4 images.
- Date, reference, notes.

Team staff (not outsourced) keep a plain payment with a receipt: no task matching and no credit, since they have no tasks.

### Finance > Worker Payments
Receipt thumbnail, "Covers 6 tasks · 120 credit" on each row, and a detail view with the tasks and the full receipt. Cards on phones. A deactivated worker with a balance can still be paid.

### Worker's Payments tab
- "To pay" figure with a **Pay** button.
- **Unpaid:** a **Pay** button that opens the dialog on Pick tasks.
- **Paid:** each task says which payment paid it, or "Paid outside payments".
- **Lump sums** becomes **Payments:** receipt and tasks covered.
- **Use credit** button when credit covers a ready task, so tasks can be settled without new money. (My addition: without it, such tasks stay "unpaid" until another payment.)

### Worker's own dashboard
It currently shows "Earned" and "Paid". After this change those rows would stop adding up, so they become **Earned, not yet paid**, **Credit**, **Available balance** and **Paid to date**.

## 6. Safeguards

- One server module does all the money matching. The dialog preview uses the same calculation.
- The server recalculates on save. If anything changed since you opened the dialog, nothing is saved and you see the new preview.
- Each payment runs in one transaction with the worker locked, so two people cannot pay the same task.
- A repeated click or retry cannot create a second payment (unique request id).
- A failed save removes the uploaded receipt.
- Receipts go in a **private** bucket and are shown only to people allowed to see payments, and to the outsourced worker who was paid (added later the same day, section 9).
- If a task's applied money ever differs from its price, the Payments tab shows a warning instead of a silently wrong figure.
- Every payment is written to the audit log and each order's activity.

## 7. Build order

1. **Receipts.** `receipt_paths` on payments, upload and viewing, new dialog layout. Usable on its own.
2. **Money model.** Allocation table, matching function with its tests, lump sum and pick tasks.
3. **All the rules in section 4.** Released together with step 2, never without it.
4. **Screens** in section 5, the worker dashboard, and the docs (`REQUIREMENTS.md` records "payments are not itemized", which this replaces; specification §58 already asks for tracking per task).

## 8. Testing and release

- Tests for the matching function: exact fit, leftover, skipped task, two payments funding one task, price up and down, delete payment, two currencies, zero-price task.
- Tests for each rule in section 4, then type check, lint, and checks on desktop and phone widths.
- Your dev server uses real data. Database writes will be checked inside transactions that are rolled back; a real test payment happens only if you approve it.
- **Release order matters.** The migration only adds things. But the currently deployed site does not know about allocations, so deploy the new code **before** recording any real payment; otherwise the live site would subtract it twice.
- Do not run `scripts/pay-amarish.ts` after this ships. It flags tasks paid directly, bypassing payments.

## 9. Decisions for you

| Question | I suggest |
|---|---|
| A task is too big for the money: skip it, or stop there? | Skip it and pay the ones that fit. |
| Can "Pick tasks" pay unfinished tasks (advance)? | Yes, in the separate "Advance" group. You have done this before. |
| Should workers see receipts on their dashboard? | Not yet. **Changed 2026-12-28:** the owner asked for it. The dashboard lists the worker's own payments (date, amount, reference, tasks covered, receipts), not the team's notes. |

## Not included
PDF receipts, notifying the worker about a payment, and currency conversion.
