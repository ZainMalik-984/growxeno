"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Ban, Plus, Loader2, CreditCard } from "lucide-react";

import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { assignPaypalToVvroAction, blockPaypalAction } from "@/lib/fiverr-buyer/actions";
import type { AssignablePaypal } from "@/lib/fiverr-buyer/queries";

type AssignedPaypal = { id: string; email: string; qrCodeUrl: string | null };

export function AssignedPaypalSection({
  vvroId,
  assignedPaypal,
  assignablePaypals,
  canManage,
}: {
  vvroId: string;
  assignedPaypal: AssignedPaypal | null;
  assignablePaypals: AssignablePaypal[];
  canManage: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [showModal, setShowModal] = useState(false);
  const [selectedPaypalId, setSelectedPaypalId] = useState("");

  const handleBlock = () => {
    if (!assignedPaypal) return;
    startTransition(async () => {
      const result = await blockPaypalAction({ vvroId, paypalId: assignedPaypal.id });
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  };

  const handleAssign = () => {
    if (!selectedPaypalId) return;
    startTransition(async () => {
      const result = await assignPaypalToVvroAction({ vvroId, paypalId: selectedPaypalId });
      if (result.ok) {
        toast.success(result.message);
        setShowModal(false);
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <div className="flex items-center gap-1.5">
            <CreditCard className="size-3 text-zinc-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Active PayPal</span>
          </div>
          {canManage && !assignedPaypal && (
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="flex items-center gap-1 text-[11px] font-medium text-indigo-500 hover:text-indigo-700 transition-colors"
            >
              <Plus className="size-3" />
              Assign
            </button>
          )}
        </div>

        {assignedPaypal ? (
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Link
              href={`/fiverr-accounts/paypal/${assignedPaypal.id}`}
              className="text-[13px] font-medium text-ink hover:underline truncate"
            >
              {assignedPaypal.email}
            </Link>
            {canManage && (
              <button
                type="button"
                onClick={handleBlock}
                disabled={pending}
                className="flex shrink-0 items-center gap-1 text-[11px] text-red-500 hover:text-red-700 disabled:opacity-30 transition-colors"
              >
                {pending ? <Loader2 className="size-3 animate-spin" /> : <Ban className="size-3" />}
                Block
              </button>
            )}
          </div>
        ) : (
          <div className="px-4 py-3 text-[12px] text-zinc-400">None assigned.</div>
        )}
      </div>

      {showModal && (
        <Modal open onClose={() => setShowModal(false)} labelledBy="assign-paypal-title">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 id="assign-paypal-title" className="text-[14px] font-semibold text-zinc-900">Assign PayPal</h2>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              aria-label="Close"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100"
            >
              ✕
            </button>
          </div>
          <div className="p-4 space-y-3">
            {assignablePaypals.length === 0 ? (
              <p className="text-[13px] text-zinc-500">No unassigned active PayPal accounts.</p>
            ) : (
              <>
                <div className="space-y-1.5">
                  {assignablePaypals.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center gap-3 cursor-pointer rounded-lg border border-zinc-200 px-3 py-2 text-[13px] hover:bg-zinc-50 has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50"
                    >
                      <input
                        type="radio"
                        name="paypal-assign"
                        value={p.id}
                        checked={selectedPaypalId === p.id}
                        onChange={() => setSelectedPaypalId(p.id)}
                        className="text-indigo-600"
                      />
                      <span className="font-medium text-zinc-800">{p.email}</span>
                    </label>
                  ))}
                </div>
                <Button
                  variant="primary"
                  onClick={handleAssign}
                  disabled={!selectedPaypalId || pending}
                  className="w-full"
                >
                  {pending ? "Assigning…" : "Assign"}
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
