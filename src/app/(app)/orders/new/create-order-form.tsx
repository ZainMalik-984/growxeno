"use client";

import { CircleAlert, ClipboardList, Clock, PackagePlus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { addOrderItemAction, assignOrderItemWorkerAction, createOrderAction } from "@/lib/orders/actions";
import type { AssignmentMessageOutcome } from "@/lib/orders/assignment-notify";
import { CreatedOrderNotify } from "./created-order-notify";
import type { ServicePickerRow } from "@/lib/services/queries";
import { nowPktInputValue, parseInstant, pktInputToIso, PKT_TIME_ZONE } from "@/lib/time/pkt";
import { cn } from "@/lib/utils";
import { CustomerPicker, type SelectedCustomer } from "../customer-picker";
import {
  FIELD_CLASS,
  FormField,
  Muted,
  OptionalTag,
  SegmentedControl,
  SummaryRow,
  TEXTAREA_CLASS,
} from "./order-form-fields";
import {
  type AssignableWorker,
  describeItem,
  draftCost,
  type DraftItem,
  formatCount,
  ITEM_FIELD_ORDER,
  type ItemErrors,
  type ItemFieldKey,
  itemFieldId,
  OrderItemEditor,
  validateItem,
} from "./order-item-editor";
import { GrowXenoLoader } from "@/components/brand/grow-xeno-loader";

// Owner-directed simplification (confirmed directly, 2026-09-27: "currently
// there are only two sources for order Fiverr and External"), replacing the
// original generic four-value enum (DIRECT/WHOLESALE/MANUAL/OTHER).
type Source = "FIVERR" | "EXTERNAL";

const SOURCE_OPTIONS = [
  { value: "FIVERR", label: "Fiverr" },
  { value: "EXTERNAL", label: "External" },
] as const satisfies ReadonlyArray<{ value: Source; label: string }>;

/** Orders are priced in USD unless a currency is sent; this form never sends one (service.ts defaults it). */
const ORDER_CURRENCY = "USD";

// Same rule the server applies (src/lib/orders/actions.ts, service.ts), checked
// up front so a typo is caught BEFORE the order exists rather than after it.
const MONEY = /^\d+(\.\d{1,2})?$/;

type FieldKey = "fiverrAccount" | "totalAmount" | "deadline";
type Errors = Partial<Record<FieldKey, string>>;

function withoutKeys<K extends string>(errors: Partial<Record<K, string>>, keys: readonly K[]): Partial<Record<K, string>> {
  const next = { ...errors };
  for (const key of keys) delete next[key];
  return next;
}

/** DOM id per order field, in on-screen order — the first invalid one gets focus. */
const FIELD_IDS: Record<FieldKey, string> = {
  fiverrAccount: "order-fiverr-account",
  totalAmount: "order-total-amount",
  deadline: "order-deadline",
};

/** Phones: a section is a full-width white band, not a floating card. */
const PHONE_SECTION = "max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0 max-sm:px-4 max-sm:py-6 max-sm:shadow-none";

const blankItem = (key: string): DraftItem => ({
  key,
  serviceId: "",
  channelLink: "",
  startingCount: "",
  requiredCount: "",
  workerId: "",
  workerCost: null,
  workerCostCurrency: null,
});

/** The Fiverr account last used for a new order, on this device only (a convenience, so storage failures are ignored). */
const LAST_FIVERR_ACCOUNT = "gx:new-order:fiverr-account";
function recallFiverrAccount(): string | null {
  try {
    return window.localStorage.getItem(LAST_FIVERR_ACCOUNT);
  } catch {
    return null;
  }
}
function rememberFiverrAccount(id: string) {
  try {
    if (id) window.localStorage.setItem(LAST_FIVERR_ACCOUNT, id);
  } catch {
    // Private mode or blocked storage: nothing to remember.
  }
}

function formatDeadline(value: string): string {
  const date = parseInstant(value);
  if (!date) return value;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: PKT_TIME_ZONE });
}

export function CreateOrderForm({
  fiverrAccounts,
  services,
  canCreateCustomer,
  workers,
}: {
  fiverrAccounts: ReadonlyArray<{ id: string; name: string }>;
  services: readonly ServicePickerRow[];
  canCreateCustomer: boolean;
  /** Outsourced workers, for people who can assign (2026-11-12); undefined otherwise. */
  workers?: readonly AssignableWorker[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  // Fiverr by default (owner request, 2026-11-18): most orders come in there. The account
  // starts on the only one there is, or the one used last on this device.
  // With no Fiverr account set up yet, External is the only workable start.
  const [source, setSource] = useState<Source>(fiverrAccounts.length > 0 ? "FIVERR" : "EXTERNAL");
  const [externalReference, setExternalReference] = useState("");
  const [customer, setCustomer] = useState<SelectedCustomer | null>(null);
  const [fiverrAccountId, setFiverrAccountId] = useState(() => (fiverrAccounts.length === 1 ? fiverrAccounts[0]!.id : ""));
  useEffect(() => {
    if (fiverrAccounts.length < 2) return;
    const last = recallFiverrAccount();
    // Browser storage only exists after hydration, so the remembered account is applied here, once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (last && fiverrAccounts.some((account) => account.id === last)) setFiverrAccountId((current) => current || last);
  }, [fiverrAccounts]);
  const [showNotes, setShowNotes] = useState(false);
  const [totalAmount, setTotalAmount] = useState("");
  const [deadline, setDeadline] = useState("");
  // Empty: now. Set for an order that came in earlier (2026-11-18).
  const [orderedAt, setOrderedAt] = useState("");
  const [notes, setNotes] = useState("");

  // Items (2026-11-03: several can be entered before the order is created).
  // One blank item shows by default; left blank, it means "no item yet"
  // (confirmed directly, 2026-10-09: creation should have "no much hurdles").
  const keySeq = useRef(1);
  const [items, setItems] = useState<DraftItem[]>(() => [blankItem("i0")]);
  const [itemErrors, setItemErrors] = useState<Record<string, ItemErrors>>({});
  // Links the YouTube look-up rejected, per item (2026-11-12): these block creating.
  const [linkProblems, setLinkProblems] = useState<Record<string, string>>({});
  const setLinkProblem = (key: string, problem: string | null) =>
    setLinkProblems((current) => {
      if ((current[key] ?? null) === problem) return current;
      const next = { ...current };
      if (problem) next[key] = problem;
      else delete next[key];
      return next;
    });
  // After creating: who was told, and WhatsApp messages still to send.
  const [created, setCreated] = useState<{ orderId: string; deliveries: AssignmentMessageOutcome[] } | null>(null);
  /** Field to focus once the list re-renders (after Add / Duplicate). */
  const focusAfterRender = useRef<string | null>(null);
  useEffect(() => {
    if (!focusAfterRender.current) return;
    document.getElementById(focusAfterRender.current)?.focus();
    focusAfterRender.current = null;
  }, [items]);

  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | undefined>();

  const fiverrAccountName = fiverrAccounts.find((a) => a.id === fiverrAccountId)?.name;

  const clearError = (key: FieldKey) => {
    if (errors[key]) setErrors((current) => withoutKeys(current, [key]));
  };

  const changeSource = (next: Source) => {
    setSource(next);
    clearError("fiverrAccount");
  };

  const newKey = () => `i${keySeq.current++}`;

  const updateItem = (next: DraftItem, touched: ItemFieldKey[]) => {
    setItems((current) => current.map((item) => (item.key === next.key ? next : item)));
    if (itemErrors[next.key]) {
      setItemErrors((current) => ({ ...current, [next.key]: withoutKeys(current[next.key] ?? {}, touched) }));
    }
  };

  const addItem = () => {
    const key = newKey();
    setItems((current) => [...current, blankItem(key)]);
    focusAfterRender.current = itemFieldId(key, "service");
  };

  /** Copies the link and counts into a new item right below; only the service is left to choose. */
  const duplicateItem = (original: DraftItem) => {
    const key = newKey();
    setItems((current) => {
      const at = current.findIndex((item) => item.key === original.key);
      const copy: DraftItem = { ...original, key, serviceId: "", workerId: "", workerCost: null, workerCostCurrency: null };
      return [...current.slice(0, at + 1), copy, ...current.slice(at + 1)];
    });
    focusAfterRender.current = itemFieldId(key, "service");
  };

  const removeItem = (key: string) => {
    setItems((current) => {
      const rest = current.filter((item) => item.key !== key);
      return rest.length > 0 ? rest : [blankItem(newKey())];
    });
    setItemErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (source === "FIVERR" && !fiverrAccountId) {
      next.fiverrAccount = "Choose the Fiverr account this order came in on.";
    }
    if (totalAmount.trim() && !MONEY.test(totalAmount.trim())) {
      next.totalAmount = "Enter an amount like 120 or 120.50.";
    }
    if (deadline && !pktInputToIso(deadline)) {
      next.deadline = "Enter a valid deadline.";
    } else if (!deadline && items.some((item) => item.serviceId && item.workerId)) {
      next.deadline = "Set a deadline to assign workers.";
    }
    return next;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || submittingRef.current) return; // no duplicate submissions

    setServerError(undefined);
    const found = validate();
    const foundItems: Record<string, ItemErrors> = {};
    for (const item of items) {
      const itemFound = validateItem(item, services, items.length === 1);
      if (!itemFound.channelLink && item.serviceId && linkProblems[item.key]) itemFound.channelLink = linkProblems[item.key];
      if (Object.keys(itemFound).length > 0) foundItems[item.key] = itemFound;
    }
    setErrors(found);
    setItemErrors(foundItems);

    const invalidIds = [
      ...(Object.keys(FIELD_IDS) as FieldKey[]).filter((key) => found[key]).map((key) => FIELD_IDS[key]),
      ...items.flatMap((item) =>
        ITEM_FIELD_ORDER.filter((field) => foundItems[item.key]?.[field]).map((field) => itemFieldId(item.key, field)),
      ),
    ];
    if (invalidIds.length > 0) {
      document.getElementById(invalidIds[0])?.focus();
      return;
    }

    const toAdd = items.filter((item) => item.serviceId);

    submittingRef.current = true;
    startTransition(async () => {
      try {
        const result = await createOrderAction({
          source,
          externalReference: externalReference.trim() || undefined,
          customerId: customer?.id ?? null,
          fiverrAccountId: source === "FIVERR" ? fiverrAccountId || null : null,
          totalAmount: totalAmount.trim() || undefined,
          deadline: deadline ? pktInputToIso(deadline) : null,
          orderedAt: orderedAt ? (pktInputToIso(orderedAt) ?? undefined) : undefined,
          notes: notes.trim() || undefined,
        });
        if (!result.ok) {
          setServerError(result.error);
          return;
        }

        // One at a time, so items keep the order they were entered in.
        let failed = 0;
        let firstFailure = "";
        let assignFailed = 0;
        const deliveries: AssignmentMessageOutcome[] = [];
        for (const item of toAdd) {
          const d = describeItem(item, services);
          const itemResult = await addOrderItemAction({
            orderId: result.orderId,
            serviceId: item.serviceId,
            channelLink: d.metricType || d.service?.hasLink ? item.channelLink.trim() || undefined : undefined,
            targetCount: d.metricType && d.targetValue !== null ? d.targetValue : undefined,
            currentCount: d.metricType ? d.startingValue : undefined,
          });
          if (!itemResult.ok) {
            failed += 1;
            firstFailure ||= itemResult.error;
            continue;
          }
          const cost = workers ? draftCost(item, services, workers) : null;
          if (item.workerId && cost) {
            const assigned = await assignOrderItemWorkerAction({
              itemId: itemResult.itemId,
              outsourcedWorkerId: item.workerId,
              cost: cost.cost,
              costCurrency: cost.currency,
            });
            if (!assigned.ok) {
              assignFailed += 1;
              firstFailure ||= assigned.error;
            } else if (assigned.delivery) {
              deliveries.push(assigned.delivery);
            }
          }
        }
        if (assignFailed > 0) {
          toast.error(
            assignFailed === 1
              ? `One worker could not be assigned: ${firstFailure}`
              : `${assignFailed} workers could not be assigned: ${firstFailure}`,
          );
        }
        if (failed > 0) {
          toast.error(
            failed === 1
              ? `Order created, but one item could not be added: ${firstFailure}`
              : `Order created, but ${failed} items could not be added: ${firstFailure}`,
          );
        }

        toast.success(result.message);
        // WhatsApp has to be sent by hand: show those first, then go to the order.
        if (deliveries.some((delivery) => delivery.whatsappUrl)) {
          setCreated({ orderId: result.orderId, deliveries });
          return;
        }
        router.push(`/orders/${result.orderId}`);
      } catch {
        setServerError("Something went wrong while creating the order. Please try again.");
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const errorCount =
    Object.keys(errors).length + Object.values(itemErrors).reduce((sum, e) => sum + Object.keys(e).length, 0);
  const addedItems = items.filter((item) => item.serviceId);
  const busy = pending;

  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      {created ? (
        <CreatedOrderNotify deliveries={created.deliveries} onDone={() => router.push(`/orders/${created.orderId}`)} />
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-6">
        <fieldset disabled={busy} className="min-w-0 space-y-5 max-sm:space-y-3">
          {/* ── A. Order details (primary) ─────────────────────────────── */}
          {/* Phones: full-width bands with no boxes inside boxes (2026-11-12). */}
          {/* Compact (2026-11-18, owner request): source, account and reference on one row; hints only where they matter. */}
          <Card className={cn("border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)] sm:p-6", PHONE_SECTION)}>
            <CardHeader icon={ClipboardList} tone="indigo" title="Order details" />

            <div className="-mt-2 grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-1.5">
                <p id="order-source-label" className="text-[13px] font-medium text-zinc-800">
                  Source
                </p>
                <SegmentedControl
                  name="order-source"
                  labelledBy="order-source-label"
                  value={source}
                  options={SOURCE_OPTIONS}
                  onChange={changeSource}
                />
              </div>

              {source === "FIVERR" ? (
                <FormField
                  label="Fiverr account"
                  htmlFor="order-fiverr-account"
                  hint={
                    fiverrAccounts.length === 0 ? (
                      <>
                        None set up yet.{" "}
                        <Link href="/fiverr-accounts/new" className="font-medium text-indigo-600 hover:underline">
                          Add a Fiverr account
                        </Link>
                      </>
                    ) : undefined
                  }
                  error={errors.fiverrAccount}
                >
                  <Select
                    id="order-fiverr-account"
                    className={FIELD_CLASS}
                    value={fiverrAccountId}
                    disabled={fiverrAccounts.length === 0}
                    aria-invalid={Boolean(errors.fiverrAccount) || undefined}
                    aria-describedby={errors.fiverrAccount ? "order-fiverr-account-error" : undefined}
                    onChange={(event) => {
                      setFiverrAccountId(event.target.value);
                      rememberFiverrAccount(event.target.value);
                      clearError("fiverrAccount");
                    }}
                  >
                    <option value="">Choose an account…</option>
                    {fiverrAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}

              <FormField
                label={source === "FIVERR" ? "Fiverr order #" : "Reference"}
                htmlFor="order-external-reference"
                tag={<OptionalTag />}
                className={source === "FIVERR" ? undefined : "lg:col-span-2"}
              >
                <Input
                  id="order-external-reference"
                  className={FIELD_CLASS}
                  placeholder={source === "FIVERR" ? "FO81A2B3C4D5" : "Your order or invoice no."}
                  value={externalReference}
                  onChange={(event) => setExternalReference(event.target.value)}
                />
              </FormField>

              <FormField
                label="Customer"
                htmlFor="order-customer"
                tag={<OptionalTag />}
                className="sm:col-span-2 lg:col-span-3"
              >
                <CustomerPicker
                  id="order-customer"
                  initial={customer}
                  onChange={setCustomer}
                  canCreate={canCreateCustomer}
                  inputClassName={FIELD_CLASS}
                />
              </FormField>

              <FormField label="Order price" htmlFor="order-total-amount" tag={<OptionalTag />} error={errors.totalAmount}>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-zinc-500">
                    {ORDER_CURRENCY}
                  </span>
                  <Input
                    id="order-total-amount"
                    className={cn(FIELD_CLASS, "pl-12 tabular-nums")}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={totalAmount}
                    aria-invalid={Boolean(errors.totalAmount) || undefined}
                    aria-describedby={errors.totalAmount ? "order-total-amount-error" : undefined}
                    onChange={(event) => {
                      setTotalAmount(event.target.value);
                      clearError("totalAmount");
                    }}
                  />
                </div>
              </FormField>

              <FormField
                label="Deadline"
                htmlFor="order-deadline"
                tag={
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <Clock aria-hidden="true" className="size-3" />
                    Needed before processing
                  </span>
                }
                error={errors.deadline}
              >
                <Input
                  id="order-deadline"
                  className={FIELD_CLASS}
                  type="datetime-local"
                  value={deadline}
                  aria-invalid={Boolean(errors.deadline) || undefined}
                  aria-describedby={errors.deadline ? "order-deadline-error" : undefined}
                  onChange={(event) => {
                    setDeadline(event.target.value);
                    clearError("deadline");
                  }}
                />
              </FormField>

              <FormField label="Order date" htmlFor="order-ordered-at" tag={<OptionalTag />}>
                <Input
                  id="order-ordered-at"
                  className={FIELD_CLASS}
                  type="datetime-local"
                  value={orderedAt}
                  max={nowPktInputValue()}
                  onChange={(event) => setOrderedAt(event.target.value)}
                  aria-label="Order date (leave empty for now)"
                />
              </FormField>

              {showNotes ? (
                <FormField label="Notes" htmlFor="order-notes" tag={<OptionalTag />} className="sm:col-span-2 lg:col-span-3">
                  <Textarea
                    id="order-notes"
                    className={TEXTAREA_CLASS}
                    rows={2}
                    autoFocus
                    placeholder="Anything the team should know about this order"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </FormField>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="inline-flex w-fit items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 sm:col-span-2 lg:col-span-3"
                >
                  <Plus aria-hidden="true" className="size-3.5" /> Add notes
                </button>
              )}
            </div>
          </Card>

          {/* ── B. Items (optional, secondary) ─────────────────────────── */}
          <Card className={cn("border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6", PHONE_SECTION)}>
            <CardHeader
              icon={PackagePlus}
              tone="emerald"
              title="Items"
              description="Add now or later. Duplicate one to reuse its link."
              actions={
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-500 ring-1 ring-inset ring-zinc-200">
                  Optional
                </span>
              }
            />

            <ol className="space-y-3 max-sm:space-y-0 max-sm:divide-y max-sm:divide-zinc-200 max-sm:border-y max-sm:border-zinc-200">
              {items.map((item, index) => (
                <li key={item.key}>
                  <OrderItemEditor
                    item={item}
                    index={index}
                    total={items.length}
                    services={services}
                    errors={itemErrors[item.key] ?? {}}
                    onChange={updateItem}
                    onDuplicate={() => duplicateItem(item)}
                    onRemove={() => removeItem(item.key)}
                    onLinkProblem={(problem) => setLinkProblem(item.key, problem)}
                    workers={workers}
                    deadlineSet={Boolean(deadline)}
                  />
                </li>
              ))}
            </ol>

            <button
              type="button"
              onClick={addItem}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-[10px] border border-dashed max-sm:mt-4 border-zinc-300 px-3 py-2.5 text-[13px] font-medium text-zinc-600 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
            >
              <Plus aria-hidden="true" className="size-4" />
              Add another item
            </button>
          </Card>
        </fieldset>

        {/* ── Summary + actions (wide screens) ─────────────────────────── */}
        <aside className="hidden xl:sticky xl:top-20 xl:block">
          <Card className="border-zinc-200/80 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.12)] sm:p-6">
            <h2 className="text-[15px] font-semibold text-zinc-900">Summary</h2>
            <p className="mt-0.5 text-xs text-zinc-500">Updates as you fill in the form.</p>

            <dl className="mt-4 divide-y divide-zinc-100 border-y border-zinc-100">
              <SummaryRow label="Source">
                {source === "FIVERR" ? (
                  <>
                    Fiverr
                    <span className="block text-xs font-normal text-zinc-500">
                      {fiverrAccountName ?? <span className="text-amber-700">Account not chosen</span>}
                    </span>
                  </>
                ) : (
                  "External"
                )}
              </SummaryRow>
              <SummaryRow label="Reference">
                <span className="break-all">{externalReference.trim() || <Muted>—</Muted>}</span>
              </SummaryRow>
              <SummaryRow label="Customer">{customer?.name ?? <Muted>Not linked</Muted>}</SummaryRow>
              <SummaryRow label="Price">
                {totalAmount.trim() && MONEY.test(totalAmount.trim()) ? (
                  <span className="tabular-nums">
                    {ORDER_CURRENCY} {Number(totalAmount.trim()).toFixed(2)}
                  </span>
                ) : (
                  <Muted>—</Muted>
                )}
              </SummaryRow>
              <SummaryRow label="Deadline">
                {deadline ? formatDeadline(deadline) : <span className="font-normal text-amber-700">Not set yet</span>}
              </SummaryRow>
              <SummaryRow label={addedItems.length > 1 ? `Items (${addedItems.length})` : "Item"}>
                {addedItems.length === 0 ? (
                  <Muted>None</Muted>
                ) : (
                  <ul className="space-y-1.5">
                    {addedItems.map((item) => {
                      const d = describeItem(item, services);
                      return (
                        <li key={item.key}>
                          {d.service?.name}
                          {d.metricType && d.targetValue !== null ? (
                            <span className="block text-xs font-normal text-emerald-700 tabular-nums">
                              Target {formatCount(d.targetValue)} {d.metricUnit}
                            </span>
                          ) : null}
                          {item.workerId ? (
                            <span className="block text-xs font-normal text-zinc-500">
                              To {workers?.find((w) => w.id === item.workerId)?.name}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SummaryRow>
            </dl>

            <p className="mt-4 flex items-center gap-2 text-xs text-zinc-500">
              <span className="size-1.5 rounded-full bg-zinc-400" aria-hidden="true" />
              Starts as <span className="font-medium text-zinc-700">Pending</span>
            </p>

            <FormFeedback serverError={serverError} errorCount={errorCount} className="mt-4" />

            <div className="mt-5 space-y-2">
              <SubmitButton busy={busy} itemCount={addedItems.length} className="w-full" />
              <Link
                href="/orders"
                className={buttonVariants({ variant: "ghost", className: "h-9 w-full rounded-[8px]" })}
                aria-disabled={busy || undefined}
              >
                Cancel
              </Link>
            </div>
          </Card>
        </aside>
      </div>

      {/* ── Sticky action bar (below xl) ───────────────────────────────── */}
      <div className="sticky bottom-3 z-20 mt-5 xl:hidden max-sm:-mx-4 max-sm:-mb-5 max-sm:bottom-0 max-sm:mt-0">
        <div className="rounded-[14px] border border-zinc-200/80 bg-white/95 p-3 shadow-[0_8px_30px_-8px_rgba(16,24,40,0.18)] backdrop-blur supports-[backdrop-filter]:bg-white/80 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:shadow-[0_-4px_16px_-8px_rgba(16,24,40,0.12)]">
          <FormFeedback serverError={serverError} errorCount={errorCount} className="mb-3" />
          <div className="flex items-center justify-between gap-3">
            <p className="hidden text-xs text-zinc-500 sm:block">
              Starts as <span className="font-medium text-zinc-700">Pending</span>
              {addedItems.length > 0 ? ` · ${addedItems.length} ${addedItems.length === 1 ? "item" : "items"}` : null}
              {!deadline ? <span className="text-amber-700"> · deadline not set</span> : null}
            </p>
            <div className="flex flex-1 items-center justify-end gap-2">
              <Link
                href="/orders"
                className={buttonVariants({ variant: "secondary", className: "h-10 rounded-[8px] px-4" })}
                aria-disabled={busy || undefined}
              >
                Cancel
              </Link>
              <SubmitButton busy={busy} itemCount={addedItems.length} className="flex-1 sm:flex-none" />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

function SubmitButton({ busy, itemCount, className }: { busy: boolean; itemCount: number; className?: string }) {
  return (
    <Button
      type="submit"
      variant="accent"
      disabled={busy}
      className={cn("h-10 rounded-[8px] px-5 text-sm font-semibold", className)}
    >
      {busy ? (
        <>
          <GrowXenoLoader size="xs" variant="light" label="" />
          {itemCount > 0 ? "Creating order and items…" : "Creating order…"}
        </>
      ) : (
        "Create order"
      )}
    </Button>
  );
}

function FormFeedback({
  serverError,
  errorCount,
  className,
}: {
  serverError?: string;
  errorCount: number;
  className?: string;
}) {
  if (!serverError && errorCount === 0) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-[8px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700",
        className,
      )}
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {serverError ??
          (errorCount === 1 ? "One field needs attention." : `${errorCount} fields need attention.`)}
      </span>
    </div>
  );
}
