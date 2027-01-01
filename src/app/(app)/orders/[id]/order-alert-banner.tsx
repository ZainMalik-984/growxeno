"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { resolveOrderAlertAction } from "@/lib/orders/actions";
import { ALERT_AUDIENCE_LABELS, ALERT_LEVEL_LABELS, ALERT_MAX_NOTE, worstFirst, type OrderAlertRow, type OrderAlertViewer } from "@/lib/orders/alert-rules";
import { ALERT_TONE } from "@/lib/orders/alert-tone";
import { cn } from "@/lib/utils";
import { OrderAlertDialog } from "./order-alert-dialog";
import { OrderAlertForm } from "./order-alert-form";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/**
 * The open alerts, at the top of the order (owner request, 2026-12-31). Rows
 * arrive already filtered for the viewer (visibility.ts): a worker gets only the
 * alert for all, with no names. The popups live here, not on a row, so a refresh
 * that removes a row doesn't close one someone is typing in.
 */
export function OrderAlertBanner({
  orderId,
  alerts,
  canManage,
  showAudience,
  viewers,
}: {
  orderId: string;
  /** Open alerts only, newest first. */
  alerts: readonly OrderAlertRow[];
  canManage: boolean;
  /** For the team: say whether workers can read each one. */
  showAudience: boolean;
  viewers: readonly OrderAlertViewer[];
}) {
  const [editing, setEditing] = useState<OrderAlertRow | null>(null);
  const [resolving, setResolving] = useState<OrderAlertRow | null>(null);

  return (
    <>
      {alerts.length > 0 ? (
        <section aria-label="Order alerts" className="mb-5 space-y-3">
          {worstFirst(alerts).map((alert) => {
            const tone = ALERT_TONE[alert.level];
            const Icon = tone.icon;
            return (
              <div
                key={alert.id}
                className={cn("flex flex-col gap-3 rounded-[12px] border px-4 py-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:flex-row sm:items-start sm:justify-between", tone.box)}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px] bg-white ring-1 ring-inset", tone.mark, tone.ring)}>
                    <Icon aria-hidden="true" className="size-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <p className={cn("flex flex-wrap items-center gap-2 text-sm font-semibold", tone.text)}>
                      {ALERT_LEVEL_LABELS[alert.level]}
                      {showAudience ? (
                        <span className={cn("rounded-full bg-white px-2 py-px text-[11px] font-semibold ring-1 ring-inset", tone.chip)}>{ALERT_AUDIENCE_LABELS[alert.audience]}</span>
                      ) : null}
                    </p>
                    <p className={cn("mt-0.5 whitespace-pre-wrap text-[13px] [overflow-wrap:anywhere]", tone.text)}>{alert.body}</p>
                    <p className={cn("mt-1 text-xs", tone.muted)}>
                      {alert.createdByLabel ? `Added by ${alert.createdByLabel} · ` : ""}
                      {dateFormat.format(alert.createdAt)} PKT
                    </p>
                  </div>
                </div>
                {canManage ? (
                  <div className="flex shrink-0 justify-end gap-2">
                    <Button size="sm" onClick={() => setEditing(alert)}>
                      Update
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => setResolving(alert)}>
                      Resolve
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {editing ? (
        <OrderAlertDialog title="Update alert" onClose={() => setEditing(null)}>
          <OrderAlertForm orderId={orderId} editing={editing} openAlerts={alerts} viewers={viewers} onDone={() => setEditing(null)} />
        </OrderAlertDialog>
      ) : null}
      {resolving ? (
        <OrderAlertDialog title="Resolve alert" onClose={() => setResolving(null)}>
          <ResolveForm orderId={orderId} alert={resolving} onDone={() => setResolving(null)} />
        </OrderAlertDialog>
      ) : null}
    </>
  );
}

function ResolveForm({ orderId, alert, onDone }: { orderId: string; alert: OrderAlertRow; onDone: () => void }) {
  const router = useRouter();
  const id = useId();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const resolve = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await resolveOrderAlertAction({ orderId, alertId: alert.id, note });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(result.message);
        onDone();
        router.refresh();
      } catch {
        setError("Couldn't resolve it. Check your connection and try again.");
      }
    });
  };

  return (
    <form onSubmit={resolve} className="space-y-3">
      <p className="whitespace-pre-wrap rounded-[10px] bg-zinc-50 px-3 py-2 text-[13px] text-zinc-700 [overflow-wrap:anywhere]">{alert.body}</p>
      <div>
        <label htmlFor={`${id}-note`} className="block text-[13px] font-medium text-zinc-700">
          What was done? <span className="font-normal text-zinc-400">(optional, team only)</span>
        </label>
        <Textarea id={`${id}-note`} rows={2} autoFocus value={note} maxLength={ALERT_MAX_NOTE} onChange={(event) => setNote(event.target.value)} className="mt-1.5 resize-y" />
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-red-600">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Mark resolved"}
        </Button>
      </div>
    </form>
  );
}
