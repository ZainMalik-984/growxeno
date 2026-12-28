"use client";

import { Check, Copy, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { toast } from "sonner";

import { shrinkImage } from "@/components/orders/item-updates";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import {
  applyWorkerCreditAction,
  createWorkerPaymentAction,
  deleteWorkerPaymentAction,
  getPayContextAction,
  updateWorkerPaymentAction,
  type ActionResult,
} from "@/lib/finance/actions";
import { fromMinor, minorText, planPayment, toMinor, type PayCandidate, type PayMode } from "@/lib/finance/allocation";
import { formatPay } from "@/lib/finance/format-pay";
import { CURRENCIES } from "@/lib/finance/money";
import type { PayContext } from "@/lib/finance/pay-context";
import type { WorkerPaymentRow } from "@/lib/finance/queries";
import { MAX_RECEIPTS } from "@/lib/finance/receipt-rules";
import { pktDateKey } from "@/lib/time/pkt";
import { cn } from "@/lib/utils";
import { imageFiles, ReceiptField, type PickedReceipt } from "./receipt-field";

export type PayWorkerDialogProps = {
  onClose: () => void;
  /** Editing a recorded payment. */
  row?: WorkerPaymentRow;
  workers?: readonly { id: string; fullName: string }[];
  outsourcedWorkers?: readonly { id: string; name: string; isActive: boolean }[];
  /** On a worker's own page there is nobody else to choose. */
  fixedWorker?: { id: string; name: string };
  initialMode?: PayMode;
};

const AMOUNT = /^\d+(\.\d{1,2})?$/;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** `randomUUID` needs a secure context, which a phone opening the app over the local network has not. */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) =>
    (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(digit) / 4)))).toString(16),
  );
}

type Loaded = { workerId: string; context: PayContext | null; error?: string };

/**
 * Recording money paid to a worker (2026-12-28). For an outsourced worker it
 * also says which tasks the money pays: a lump sum pays the ready ones oldest
 * first, or the tasks are picked by hand. The preview runs the same calculation
 * as the server, which refuses the save if the outcome has changed.
 */
export function PayWorkerDialog({ onClose, row, workers = [], outsourcedWorkers = [], fixedWorker, initialMode = "lump" }: PayWorkerDialogProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [workerValue, setWorkerValue] = useState(
    row ? (row.workerId ? `user:${row.workerId}` : `outsourced:${row.outsourcedWorkerId}`) : fixedWorker ? `outsourced:${fixedWorker.id}` : "",
  );
  const [chosenCurrency, setCurrency] = useState<string | null>(row?.currency ?? null);
  const [mode, setMode] = useState<PayMode>(initialMode);
  const [amount, setAmount] = useState(row?.amount ?? "");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [paymentDate, setPaymentDate] = useState(row ? row.paymentDate.toISOString().slice(0, 10) : pktDateKey());
  const [reference, setReference] = useState(row?.reference ?? "");
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [files, setFiles] = useState<PickedReceipt[]>([]);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [requestId] = useState(newId);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reload, setReload] = useState(0);

  const [kind, workerId] = workerValue ? (workerValue.split(":") as [string, string]) : [null, null];
  /** Set when this payment is matched to tasks: a new one to an outsourced worker. */
  const matchId = !row && kind === "outsourced" ? workerId : null;

  useEffect(() => {
    if (!matchId) return;
    let stale = false;
    getPayContextAction({ outsourcedWorkerId: matchId })
      .then((result) => {
        if (stale) return;
        setLoaded(result.ok ? { workerId: matchId, context: result.context } : { workerId: matchId, context: null, error: result.error });
      })
      .catch(() => {
        if (!stale) setLoaded({ workerId: matchId, context: null, error: "Couldn't load their tasks. Close this and try again." });
      });
    return () => {
      stale = true;
    };
  }, [matchId, reload]);

  const current = loaded?.workerId === matchId ? loaded : null;
  const context = current?.context ?? null;
  const loading = matchId !== null && current === null;
  // The amount box waits for their tasks: which of it or the task list shows depends on them.
  const awaitingTasks = matchId !== null && context === null;
  const currency = chosenCurrency ?? context?.tasks.find((task) => task.ready)?.currency ?? context?.tasks[0]?.currency ?? "PKR";
  const money = (minor: number) => formatPay(fromMinor(minor), currency);

  // ── Receipts ──────────────────────────────────────────────────────────
  const saved = (row?.receiptIds ?? []).filter((id) => !removed.includes(id));

  const addFiles = async (chosen: File[]) => {
    if (chosen.length === 0) return;
    const room = MAX_RECEIPTS - saved.length - files.length;
    if (chosen.length > room) toast.error(`A payment holds up to ${MAX_RECEIPTS} receipt images.`);
    const shrunk = await Promise.all(chosen.slice(0, Math.max(0, room)).map(shrinkImage));
    setFiles((existing) => [...existing, ...shrunk.map((file) => ({ key: newId(), file, url: URL.createObjectURL(file) }))].slice(0, MAX_RECEIPTS));
  };

  // A screenshot pasted anywhere while the dialog is open is a receipt.
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const images = imageFiles(event.clipboardData?.files);
    if (images.length === 0) return;
    event.preventDefault();
    void addFiles(images);
  });
  useEffect(() => {
    const listen = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener("paste", listen);
    return () => document.removeEventListener("paste", listen);
  }, []);

  // ── What it will pay ──────────────────────────────────────────────────
  const tasks = context?.tasks.filter((task) => task.currency === currency) ?? [];
  const creditSources = context?.credit[currency] ?? [];
  const credit = sum(creditSources.map((source) => source.available));
  const ready = tasks.filter((task) => task.ready);
  const advance = tasks.filter((task) => !task.ready);
  const toPay = Math.max(0, sum(ready.map((task) => task.price)) - credit);

  const selected = tasks.filter((task) => picked.has(task.itemId));
  const selectedTotal = sum(selected.map((task) => task.price));
  const creditUsed = Math.min(credit, selectedTotal);
  const typed = AMOUNT.test(amount.trim()) ? toMinor(amount.trim()) : 0;
  const picking = context !== null && mode === "tasks";
  const amountMinor = picking ? selectedTotal - creditUsed : typed;
  const plan = context
    ? planPayment({ credit: creditSources, amount: amountMinor, candidates: tasks, mode, selected: new Set(selected.map((task) => task.itemId)) })
    : null;
  const creditOnly = picking && selected.length > 0 && amountMinor === 0;
  const creditPays = context && credit > 0 ? planPayment({ credit: creditSources, amount: 0, candidates: tasks, mode: "lump" }) : null;

  const canSave =
    workerValue !== "" &&
    (matchId ? context !== null && (picking ? selected.length > 0 : typed > 0) : typed > 0);

  // ── Saving ────────────────────────────────────────────────────────────
  const finish = (result: ActionResult) => {
    if (result.ok) {
      toast.success(result.message);
      onClose();
      router.refresh();
    } else {
      setError(result.error);
      // What there is to pay may have changed: show it afresh.
      setReload((count) => count + 1);
    }
  };

  const run = (action: () => Promise<ActionResult>) => {
    setError(undefined);
    startTransition(async () => {
      try {
        finish(await action());
      } catch {
        setError("Couldn't save. Check your connection, then look at the payments before trying again.");
      }
    });
  };

  const payFromCredit = (useMode: PayMode, outcome: { paid: string[]; left: number }) =>
    run(() =>
      applyWorkerCreditAction({
        outsourcedWorkerId: matchId,
        currency,
        mode: useMode,
        taskIds: useMode === "tasks" ? outcome.paid : [],
        expected: { paid: outcome.paid, left: outcome.left },
      }),
    );

  const submit = () => {
    if (creditOnly && plan) return payFromCredit("tasks", plan);
    run(() => {
      const data = {
        workerId: kind === "user" ? workerId : null,
        outsourcedWorkerId: kind === "outsourced" ? workerId : null,
        amount: picking ? minorText(amountMinor) : amount.trim(),
        currency,
        paymentDate,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        ...(row
          ? { id: row.id, removeReceiptIds: removed }
          : {
              requestId,
              mode: matchId ? mode : "lump",
              taskIds: picking ? selected.map((task) => task.itemId) : [],
              expected: plan ? { paid: plan.paid, left: plan.left } : null,
            }),
      };
      const form = new FormData();
      form.set("data", JSON.stringify(data));
      for (const receipt of files) form.append("receipts", receipt.file);
      return row ? updateWorkerPaymentAction(form) : createWorkerPaymentAction(form);
    });
  };

  const remove = () => {
    if (!row) return;
    const listed = row.tasks.slice(0, 8).map((task) => `• #${task.orderNumber} ${task.serviceName}`);
    if (row.tasks.length > listed.length) listed.push(`• and ${row.tasks.length - listed.length} more`);
    const question = row.tasks.length
      ? `Delete this payment?\n\nThese tasks become unpaid again:\n${listed.join("\n")}`
      : "Delete this payment?";
    if (!window.confirm(question)) return;
    run(() => deleteWorkerPaymentAction({ id: row.id }));
  };

  // ── Screen ────────────────────────────────────────────────────────────
  const workerName = fixedWorker?.name ?? outsourcedWorkers.find((worker) => worker.id === workerId)?.name;
  const locked = (row?.tasks.length ?? 0) > 0;
  const listed = workerValue === "" || workers.some((w) => `user:${w.id}` === workerValue) || outsourcedWorkers.some((w) => `outsourced:${w.id}` === workerValue);
  const summary = creditOnly
    ? `${money(creditUsed)} from credit, nothing to send`
    : picking
      ? selected.length === 0
        ? "Pick the tasks to pay"
        : `To send ${money(amountMinor)}${creditUsed > 0 ? ` · ${money(creditUsed)} from credit` : ""}`
      : plan && typed > 0
        ? `Pays ${count(plan.paid.length)}${plan.left > 0 ? ` · ${money(plan.left)} credit` : ""}`
        : "";

  return (
    <Modal
      open
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      labelledBy="worker-payment-dialog-title"
      className={SHEET_CLASS}
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-zinc-100 bg-white px-5 py-3.5">
        <div className="min-w-0">
          <h2 id="worker-payment-dialog-title" className="truncate text-[15px] font-semibold tracking-[-0.01em] text-zinc-900">
            {row ? "Edit payment" : fixedWorker ? `Pay ${fixedWorker.name}` : "Add payment"}
          </h2>
          <p className="text-xs text-zinc-500">{row ? `To ${row.workerName}` : "Record money you have sent."}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          aria-label="Close"
          className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-[8px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      <div className="space-y-4 px-5 py-4">
        {!fixedWorker ? (
          <Field label="Worker" htmlFor="payment-worker" hint={locked ? "Locked: this payment has paid tasks." : undefined}>
            <Select
              id="payment-worker"
              value={workerValue}
              disabled={locked}
              onChange={(event) => {
                setWorkerValue(event.target.value);
                setCurrency(null);
                setPicked(new Set());
                setAmount("");
                setError(undefined);
              }}
            >
              <option value="">Choose a worker…</option>
              {!listed ? <option value={workerValue}>{row?.workerName}</option> : null}
              {workers.map((worker) => (
                <option key={worker.id} value={`user:${worker.id}`}>
                  {worker.fullName}
                </option>
              ))}
              {outsourcedWorkers.map((worker) => (
                <option key={worker.id} value={`outsourced:${worker.id}`}>
                  {worker.name} ({worker.isActive ? "outsourced" : "deactivated"})
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {loading ? <p className="rounded-[12px] border border-zinc-200 bg-zinc-50 px-3.5 py-4 text-[13px] text-zinc-500">Loading their tasks…</p> : null}
        {current?.error ? (
          <p role="alert" className="text-[13px] text-red-600">
            {current.error}
          </p>
        ) : null}

        {context ? (
          <>
            <dl className="grid grid-cols-3 divide-x divide-zinc-200/70 overflow-hidden rounded-[12px] border border-zinc-200/80 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-12px_rgba(16,24,40,0.2)]">
              <Stat label="To pay" value={fromMinor(toPay).toLocaleString("en-US", TWO)} note={currency} highlight={toPay > 0} />
              <Stat label="Credit" value={fromMinor(credit).toLocaleString("en-US", TWO)} note={currency} />
              <Stat label="Ready tasks" value={String(ready.length)} note="done, unpaid" />
            </dl>

            {context.paymentDetails ? <PaymentDetails text={context.paymentDetails} name={workerName} /> : null}

            <div role="radiogroup" aria-label="How to pay" className="grid grid-cols-2 gap-1 rounded-[10px] bg-zinc-100 p-1">
              {(["lump", "tasks"] as const).map((option) => (
                <label
                  key={option}
                  className={cn(
                    "cursor-pointer rounded-[7px] px-3 py-1.5 text-center text-[13px] font-medium transition focus-within:ring-2 focus-within:ring-indigo-500/40",
                    mode === option ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgba(16,24,40,0.1)]" : "text-zinc-500 hover:text-zinc-800",
                  )}
                >
                  <input type="radio" name="payment-mode" className="sr-only" checked={mode === option} onChange={() => setMode(option)} />
                  {option === "lump" ? "Lump sum" : "Pick tasks"}
                </label>
              ))}
            </div>
          </>
        ) : null}

        {picking ? (
          <>
            <Field label="Currency" htmlFor="payment-currency">
              <CurrencySelect value={currency} onChange={setCurrency} />
            </Field>
            <TaskPicker ready={ready} advance={advance} picked={picked} onChange={setPicked} money={money} />
          </>
        ) : awaitingTasks ? null : (
          <>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field
                label="Amount"
                htmlFor="payment-amount"
                hint={locked ? `At least ${formatPay(row!.applied, currency)}, which is on paid tasks.` : undefined}
              >
                <Input
                  id="payment-amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-11 text-[18px] font-semibold tabular-nums"
                />
              </Field>
              <Field label="Currency" htmlFor="payment-currency">
                <CurrencySelect value={currency} onChange={setCurrency} disabled={locked} className="h-11 w-24" />
              </Field>
            </div>
            {context && toPay > 0 && typed !== toPay ? (
              <button
                type="button"
                onClick={() => setAmount(minorText(toPay))}
                className="-mt-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
              >
                Pay everything ready: {money(toPay)}
              </button>
            ) : null}
          </>
        )}

        {creditPays && creditPays.paid.length > 0 && !picking && typed === 0 ? (
          <div className="flex items-center justify-between gap-3 rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-900">
            <span>Their credit already covers {count(creditPays.paid.length)}.</span>
            <Button size="sm" onClick={() => payFromCredit("lump", creditPays)} disabled={pending}>
              Use credit
            </Button>
          </div>
        ) : null}

        {context && plan && !picking ? <LumpPreview tasks={tasks} plan={plan} typed={typed} money={money} /> : null}

        {row && row.tasks.length > 0 ? (
          <div className="rounded-[12px] border border-zinc-200/80 bg-zinc-50/60">
            <p className="border-b border-zinc-200/70 px-3.5 py-2 text-xs font-medium text-zinc-600">Paid with this payment</p>
            <ul className="max-h-40 divide-y divide-zinc-100 overflow-y-auto">
              {row.tasks.map((task) => (
                <li key={task.itemId} className="flex items-baseline justify-between gap-3 px-3.5 py-2 text-[13px]">
                  <span className="min-w-0 truncate text-zinc-700">
                    #{task.orderNumber} · {task.serviceName}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-zinc-900">{formatPay(task.amount, row.currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {!creditOnly ? (
          <>
            <ReceiptField
              paymentId={row?.id}
              saved={saved}
              picked={files}
              onAdd={(chosen) => void addFiles(chosen)}
              onRemovePicked={(key) => setFiles((existing) => existing.filter((file) => file.key !== key))}
              onRemoveSaved={(id) => setRemoved((existing) => [...existing, id])}
            />
            {kind === "outsourced" ? (
              <p className="-mt-2 text-xs text-zinc-500">
                {workerName ?? row?.workerName ?? "The worker"} can see the amount, date, reference and receipt. Notes stay with the team.
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date" htmlFor="payment-date">
                <Input id="payment-date" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
              </Field>
              <Field label="Reference" htmlFor="payment-reference">
                <Input id="payment-reference" placeholder="Transaction ID" value={reference} onChange={(event) => setReference(event.target.value)} />
              </Field>
            </div>
            <Field label="Notes" htmlFor="payment-notes">
              <Input id="payment-notes" placeholder="Optional" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
          </>
        ) : null}
      </div>

      <footer className="sticky bottom-0 z-10 space-y-2 border-t border-zinc-100 bg-white px-5 py-3">
        {error ? (
          <p role="alert" className="text-[13px] text-red-600">
            {error}
          </p>
        ) : null}
        {summary ? (
          <p aria-live="polite" className="text-[13px] font-medium tabular-nums text-zinc-700">
            {summary}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          {row ? (
            <Button variant="dangerGhost" onClick={remove} disabled={pending}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending || !canSave}>
              {pending ? "Saving…" : creditOnly ? "Use credit" : row ? "Save changes" : "Save payment"}
            </Button>
          </div>
        </div>
      </footer>
    </Modal>
  );
}

const TWO = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
const count = (tasks: number) => `${tasks} task${tasks === 1 ? "" : "s"}`;
const taskName = (task: PayCandidate) => `#${task.orderNumber} · ${task.serviceName}`;

function Stat({ label, value, note, highlight }: { label: string; value: string; note: string; highlight?: boolean }) {
  return (
    <div className={cn("px-3 py-2.5", highlight ? "bg-amber-50" : "bg-white")}>
      <dt className={cn("text-[11px] font-medium uppercase tracking-wide", highlight ? "text-amber-800" : "text-zinc-500")}>{label}</dt>
      <dd className={cn("mt-0.5 break-words text-[16px] font-semibold leading-tight tabular-nums", highlight ? "text-amber-950" : "text-zinc-900")}>
        {value}
      </dd>
      <dd className="text-[11px] text-zinc-500">{note}</dd>
    </div>
  );
}

function CurrencySelect({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string;
  onChange: (currency: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select id="payment-currency" value={value} disabled={disabled} className={className} onChange={(event) => onChange(event.target.value)}>
      {CURRENCIES.map((code) => (
        <option key={code} value={code}>
          {code}
        </option>
      ))}
    </Select>
  );
}

function PaymentDetails({ text, name }: { text: string; name?: string }) {
  const copy = () => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => toast.success("Copied."))
      .catch(() => toast.error("Couldn't copy. Select the text instead."));
  };
  return (
    <div className="flex items-start justify-between gap-3 rounded-[10px] border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Send to{name ? ` ${name}` : ""}</p>
        <p className="whitespace-pre-line break-words text-[13px] text-zinc-900">{text}</p>
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy payment details"
        className="grid size-8 shrink-0 place-items-center rounded-[8px] text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900"
      >
        <Copy aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** Which tasks a lump sum would pay, oldest first. */
function LumpPreview({
  tasks,
  plan,
  typed,
  money,
}: {
  tasks: readonly PayCandidate[];
  plan: { paid: string[]; skipped: string[]; left: number };
  typed: number;
  money: (minor: number) => string;
}) {
  if (typed <= 0) {
    return <p className="text-xs text-zinc-500">Enter an amount to see which tasks it pays, oldest first. Anything left over stays as credit.</p>;
  }
  const paid = tasks.filter((task) => plan.paid.includes(task.itemId));
  return (
    <div className="overflow-hidden rounded-[12px] border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <p className="flex items-baseline justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-3.5 py-2 text-xs font-medium text-zinc-600">
        <span>{paid.length > 0 ? `Marks ${count(paid.length)} paid` : "No task is covered yet"}</span>
        {paid.length > 0 ? <span className="tabular-nums">{money(sum(paid.map((task) => task.price)))}</span> : null}
      </p>
      {paid.length > 0 ? (
        <ul className="max-h-44 divide-y divide-zinc-100 overflow-y-auto">
          {paid.map((task) => (
            <li key={task.itemId} className="flex items-baseline gap-2.5 px-3.5 py-2 text-[13px]">
              <Check aria-hidden="true" className="size-3.5 shrink-0 self-center text-emerald-600" />
              <span className="min-w-0 flex-1 truncate text-zinc-700">{taskName(task)}</span>
              <span className="shrink-0 font-medium tabular-nums text-zinc-900">{money(task.price)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="border-t border-zinc-100 px-3.5 py-2 text-xs text-zinc-600">
        <p className="flex justify-between gap-3">
          <span>Left as credit</span>
          <span className="font-semibold tabular-nums text-zinc-900">{money(plan.left)}</span>
        </p>
        {plan.skipped.length > 0 ? <p className="mt-1 text-amber-800">{count(plan.skipped.length)} ready but not covered by this amount.</p> : null}
      </div>
    </div>
  );
}

/** Tasks to pay, ticked by hand. Unfinished ones sit apart: paying them is an advance. */
function TaskPicker({
  ready,
  advance,
  picked,
  onChange,
  money,
}: {
  ready: readonly PayCandidate[];
  advance: readonly PayCandidate[];
  picked: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
  money: (minor: number) => string;
}) {
  const allReady = ready.length > 0 && ready.every((task) => picked.has(task.itemId));
  const toggle = (ids: readonly string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };
  const row = (task: PayCandidate, note?: string) => (
    <li key={task.itemId}>
      <label className={cn("flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-[13px] hover:bg-zinc-50", picked.has(task.itemId) && "bg-indigo-50/60")}>
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-indigo-600"
          checked={picked.has(task.itemId)}
          onChange={(event) => toggle([task.itemId], event.target.checked)}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-zinc-800">{taskName(task)}</span>
          {note ? <span className="block text-xs text-amber-700">{note}</span> : null}
        </span>
        <span className="shrink-0 font-medium tabular-nums text-zinc-900">{money(task.price)}</span>
      </label>
    </li>
  );

  if (ready.length + advance.length === 0) {
    return <p className="rounded-[12px] border border-dashed border-zinc-300 px-3.5 py-6 text-center text-[13px] text-zinc-500">No unpaid tasks in this currency.</p>;
  }

  return (
    <div className="overflow-hidden rounded-[12px] border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      {ready.length > 0 ? (
        <>
          <label className="flex cursor-pointer items-center gap-3 border-b border-zinc-100 bg-zinc-50/80 px-3.5 py-2 text-xs font-medium text-zinc-600">
            <input
              type="checkbox"
              className="size-4 accent-indigo-600"
              checked={allReady}
              onChange={(event) => toggle(ready.map((task) => task.itemId), event.target.checked)}
            />
            All {count(ready.length)} ready to pay
          </label>
          <ul className="max-h-56 divide-y divide-zinc-100 overflow-y-auto">{ready.map((task) => row(task))}</ul>
        </>
      ) : (
        <p className="px-3.5 py-3 text-[13px] text-zinc-500">Nothing is ready to pay yet.</p>
      )}
      {advance.length > 0 ? (
        <details className="border-t border-zinc-100">
          <summary className="cursor-pointer px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
            Advance: {count(advance.length)} not finished yet
          </summary>
          <ul className="max-h-44 divide-y divide-zinc-100 overflow-y-auto border-t border-zinc-100">
            {advance.map((task) => row(task, task.stage === "awaiting" ? "Awaiting confirmation" : "In progress"))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
