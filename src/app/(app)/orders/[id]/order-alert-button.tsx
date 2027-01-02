"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";

import { ALERT_AUDIENCE_LABELS, ALERT_LEVEL_LABELS, worstFirst, type OrderAlertRow, type OrderAlertViewer } from "@/lib/orders/alert-rules";
import { ALERT_TONE } from "@/lib/orders/alert-tone";
import { cn } from "@/lib/utils";
import { OrderAlertDialog } from "./order-alert-dialog";
import { OrderAlertForm } from "./order-alert-form";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/**
 * The team's way to add an alert and read past ones (owner request, 2026-12-31).
 * The history here is complete; the activity feed only shows the newest entries.
 */
export function OrderAlertButton({
  orderId,
  alerts,
  canManage,
  viewers,
}: {
  orderId: string;
  /** Every alert, newest first. */
  alerts: readonly OrderAlertRow[];
  canManage: boolean;
  viewers: readonly OrderAlertViewer[];
}) {
  const [open, setOpen] = useState(false);
  const openAlerts = alerts.filter((alert) => alert.closedAt === null);
  const past = alerts.filter((alert) => alert.closedAt !== null);
  const worst = worstFirst(openAlerts)[0];
  // One open alert per audience, and there are two.
  const full = openAlerts.length >= Object.keys(ALERT_AUDIENCE_LABELS).length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 items-center gap-1.5 rounded-[8px] border border-zinc-200 bg-white px-2.5 text-[13px] font-medium text-zinc-600 shadow-[0_1px_1px_rgba(16,24,40,0.03)] transition-colors hover:border-zinc-300 hover:text-zinc-900"
      >
        <TriangleAlert aria-hidden="true" className="size-4" />
        Alert
        {worst ? (
          <>
            <span aria-hidden="true" className={cn("size-2 rounded-full", ALERT_TONE[worst.level].dot)} />
            <span className="sr-only">(open {ALERT_LEVEL_LABELS[worst.level].toLowerCase()})</span>
          </>
        ) : null}
      </button>

      {open ? (
        <OrderAlertDialog title="Order alerts" onClose={() => setOpen(false)}>
          {canManage ? (
            full ? (
              <p className="text-[13px] text-zinc-600">Both alerts are in use. Update or resolve one at the top of the order.</p>
            ) : (
              <OrderAlertForm orderId={orderId} editing={null} openAlerts={openAlerts} viewers={viewers} onDone={() => setOpen(false)} />
            )
          ) : null}

          <section className={canManage ? "mt-5 border-t border-zinc-100 pt-4" : undefined}>
            <h3 className="text-[13px] font-semibold text-zinc-900">History</h3>
            {past.length === 0 ? (
              <p className="mt-2 text-[13px] text-zinc-500">No past alerts.</p>
            ) : (
              <ul className="mt-1 divide-y divide-zinc-100">
                {past.map((alert) => (
                  <li key={alert.id} className="py-2.5">
                    <p className="whitespace-pre-wrap text-[13px] text-zinc-900 [overflow-wrap:anywhere]">{alert.body}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      <span className={cn("font-semibold", ALERT_TONE[alert.level].mark)}>{ALERT_LEVEL_LABELS[alert.level]}</span> · {ALERT_AUDIENCE_LABELS[alert.audience]} · Added by{" "}
                      {alert.createdByLabel} · {dateFormat.format(alert.createdAt)} PKT
                    </p>
                    <p className="text-xs text-zinc-500">
                      {alert.closeReason === "REPLACED" ? "Replaced" : "Resolved"} by {alert.closedByLabel}
                      {alert.closedAt ? ` · ${dateFormat.format(alert.closedAt)} PKT` : null}
                    </p>
                    {alert.resolutionNote ? (
                      <p className="mt-1.5 whitespace-pre-wrap rounded-[8px] bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 [overflow-wrap:anywhere]">
                        {alert.resolutionNote}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </OrderAlertDialog>
      ) : null}
    </>
  );
}
