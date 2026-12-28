"use client";

import { Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { OutsourcedWorkerDetail } from "@/lib/outsourced-workers/queries";
import { WORKER_NOTIFY_LABELS } from "@/lib/outsourced-workers/notify-via";
import { OutsourcedWorkerProfileForm } from "./outsourced-worker-profile-form";
import { WorkerPanel } from "./worker-panel";

/**
 * Contact details and notes, read-only by default with an Edit switch
 * (2026-11-03 redesign) — the page used to open on a tall always-editable
 * form. Editing uses the existing OutsourcedWorkerProfileForm unchanged.
 */
export function WorkerContactCard({ worker, canEdit }: { worker: OutsourcedWorkerDetail; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);

  return (
    <WorkerPanel
      title="Contact & notes"
      action={
        canEdit && !editing ? (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            Edit
          </Button>
        ) : undefined
      }
    >
      {editing ? (
        <div className="max-w-2xl px-5 py-5 sm:px-6">
          <OutsourcedWorkerProfileForm worker={worker} canEdit onDone={() => setEditing(false)} />
        </div>
      ) : (
        <div className="@container">
          <dl className="grid text-[13px] @3xl:grid-cols-2">
            <Row label="Name">{worker.name}</Row>
            <Row label="Email">
              {worker.email ? (
                <a href={`mailto:${worker.email}`} className="break-all text-indigo-600 hover:underline">
                  {worker.email}
                </a>
              ) : (
                <Muted>Not set</Muted>
              )}
            </Row>
            <Row label="Phone">
              {worker.phone ? (
                <a href={`tel:${worker.phone}`} className="text-indigo-600 hover:underline">
                  {worker.phone}
                </a>
              ) : (
                <Muted>Not set</Muted>
              )}
            </Row>
            <Row label="WhatsApp">{worker.whatsappNumber ?? <Muted>Not set</Muted>}</Row>
            <Row label="New tasks sent by">{WORKER_NOTIFY_LABELS[worker.notifyVia]}</Row>
            <Row label="Payment details">
              {worker.paymentDetails ? <span className="whitespace-pre-wrap">{worker.paymentDetails}</span> : <Muted>Not added by the worker</Muted>}
            </Row>
            <div className="bg-zinc-50/70 px-5 py-3.5 sm:px-6 @3xl:col-span-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Notes</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-zinc-800">
                {worker.notes ?? <Muted>No notes yet.</Muted>}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </WorkerPanel>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-zinc-100 px-5 py-3 sm:px-6">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-zinc-900">{children}</dd>
    </div>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="font-normal text-zinc-500">{children}</span>;
}
