"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { updateOrderAction } from "@/lib/orders/actions";
import type { OrderDetail } from "@/lib/orders/queries";
import { nowPktInputValue, pktInputToIso, toPktInputValue } from "@/lib/time/pkt";
import { CustomerPicker, type SelectedCustomer } from "../customer-picker";

// Owner-directed simplification (confirmed directly, 2026-09-27: "currently
// there are only two sources for order Fiverr and External"), replacing the
// original generic four-value enum (DIRECT/WHOLESALE/MANUAL/OTHER).
const SOURCES = ["FIVERR", "EXTERNAL"] as const;

/** The edit popup's contents: a fixed title, sectioned fields that scroll, and fixed actions. */
export function OrderProfileForm({
  order,
  titleId,
  fiverrAccounts,
  canCreateCustomer,
  onDone,
}: {
  order: OrderDetail;
  /** Labels the popup this form sits in. */
  titleId: string;
  fiverrAccounts: ReadonlyArray<{ id: string; name: string }>;
  canCreateCustomer: boolean;
  /** Closes the popup: after a save, or on Cancel. */
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [source, setSource] = useState<(typeof SOURCES)[number]>(order.source ?? "EXTERNAL");
  const [externalReference, setExternalReference] = useState(order.externalReference ?? "");
  const [customer, setCustomer] = useState<SelectedCustomer | null>(order.customer ?? null);
  const [fiverrAccountId, setFiverrAccountId] = useState(order.fiverrAccount?.id ?? "");
  const [totalAmount, setTotalAmount] = useState(order.totalAmount);
  const [deadline, setDeadline] = useState(toPktInputValue(order.deadline));
  const [orderedAt, setOrderedAt] = useState(toPktInputValue(order.createdAt));
  const [notes, setNotes] = useState(order.notes ?? "");
  const [error, setError] = useState<string | undefined>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const result = await updateOrderAction({
        orderId: order.id,
        source,
        externalReference: externalReference || undefined,
        customerId: customer?.id ?? null,
        fiverrAccountId: source === "FIVERR" ? fiverrAccountId || null : null,
        totalAmount: totalAmount || undefined,
        deadline: deadline ? pktInputToIso(deadline) : null,
        orderedAt: orderedAt ? (pktInputToIso(orderedAt) ?? undefined) : undefined,
        notes: notes || undefined,
      });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
        onDone();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <form onSubmit={submit} className="flex max-h-[92dvh] flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[15px] font-semibold text-zinc-900">
            Edit order
          </h2>
          <p className="mt-0.5 truncate text-xs text-zinc-500">{order.customer?.name ?? `Order #${order.orderNumber}`}</p>
        </div>
        <button type="button" onClick={onDone} aria-label="Close" className="rounded-[8px] p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
        <Group title="Order">
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink">Source</legend>
            <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-zinc-100 p-1">
              {SOURCES.map((value) => (
                <label
                  key={value}
                  className="cursor-pointer rounded-[8px] py-1.5 text-center text-[13px] font-medium text-zinc-500 transition-colors has-[:checked]:bg-white has-[:checked]:text-zinc-900 has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500"
                >
                  <input type="radio" name="edit-order-source" value={value} checked={source === value} onChange={() => setSource(value)} className="sr-only" />
                  {value[0] + value.slice(1).toLowerCase()}
                </label>
              ))}
            </div>
          </fieldset>

          {source === "FIVERR" ? (
            <Field label="Fiverr account" htmlFor="edit-order-fiverr-account">
              <Select id="edit-order-fiverr-account" value={fiverrAccountId} onChange={(event) => setFiverrAccountId(event.target.value)}>
                <option value="">Choose…</option>
                {fiverrAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <div className={source === "FIVERR" ? undefined : "sm:col-span-2"}>
            <Field label="Reference" htmlFor="edit-order-external-reference">
              <Input id="edit-order-external-reference" placeholder="Optional" value={externalReference} onChange={(event) => setExternalReference(event.target.value)} />
            </Field>
          </div>
        </Group>

        <Group title="Customer and price">
          <Field label="Customer" htmlFor="edit-order-customer">
            <CustomerPicker id="edit-order-customer" initial={customer} onChange={setCustomer} canCreate={canCreateCustomer} />
          </Field>
          <Field label="Order price" htmlFor="edit-order-total-amount">
            <div className="relative">
              <Input
                id="edit-order-total-amount"
                className="pr-12 tabular-nums"
                inputMode="decimal"
                placeholder="0.00"
                value={totalAmount}
                onChange={(event) => setTotalAmount(event.target.value)}
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-zinc-400">
                {order.currency}
              </span>
            </div>
          </Field>
        </Group>

        <Group title="Dates (PKT)">
          <Field label="Order date" htmlFor="edit-order-ordered-at">
            <Input id="edit-order-ordered-at" type="datetime-local" max={nowPktInputValue()} value={orderedAt} onChange={(event) => setOrderedAt(event.target.value)} />
          </Field>
          <Field label="Delivery deadline" htmlFor="edit-order-deadline" hint={deadline ? undefined : "Needed before processing."}>
            <Input id="edit-order-deadline" type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
          </Field>
        </Group>

        <Group title="Notes">
          <div className="sm:col-span-2">
            <Textarea
              id="edit-order-notes"
              aria-label="Notes"
              placeholder="Optional"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </Group>
      </div>

      <div className="border-t border-zinc-100 bg-zinc-50/60 px-5 py-3 sm:px-6">
        {error ? (
          <p role="alert" className="mb-2 text-[13px] text-red-600">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending || (source === "FIVERR" && !fiverrAccountId)}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">{title}</h3>
      <div className="grid items-start gap-x-3 gap-y-3.5 sm:grid-cols-2">{children}</div>
    </section>
  );
}
