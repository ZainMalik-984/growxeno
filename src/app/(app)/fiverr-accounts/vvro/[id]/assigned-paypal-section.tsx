"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Ban, PlusCircle, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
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
  const [showAssignModal, setShowAssignModal] = useState(false);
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
        setShowAssignModal(false);
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="border-b border-zinc-100 px-5 py-3">
        <h2 className="text-[13px] font-semibold text-ink">Active PayPal</h2>
      </div>
      <div className="p-5">
        {assignedPaypal ? (
          <div className="flex items-center justify-between gap-4">
            <div>
              <Link href={`/fiverr-accounts/paypal/${assignedPaypal.id}`} className="text-[14px] font-medium text-ink hover:underline">
                {assignedPaypal.email}
              </Link>
              <p className="mt-0.5 text-[12px] text-zinc-500">
                Assigned and active
              </p>
            </div>
            {canManage && (
              <Button
                variant="destructive"
                size="sm"
                onClick={handleBlock}
                disabled={pending}
                className="shrink-0"
              >
                {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Ban className="size-3.5" />}
                Mark as Blocked
              </Button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <p className="text-[13px] text-zinc-500">No PayPal assigned.</p>
            {canManage && (
              <Button variant="secondary" size="sm" onClick={() => setShowAssignModal(true)}>
                <PlusCircle className="size-3.5" />
                Assign PayPal
              </Button>
            )}
          </div>
        )}
      </div>

      {showAssignModal && (
        <Modal open onClose={() => setShowAssignModal(false)} labelledBy="assign-paypal-title">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 id="assign-paypal-title" className="text-[15px] font-semibold text-zinc-900">Assign PayPal</h2>
            <button type="button" onClick={() => setShowAssignModal(false)} aria-label="Close" className="rounded-[8px] p-1.5 text-zinc-400 hover:bg-zinc-100">
              ✕
            </button>
          </div>
          <div className="p-5 space-y-4">
            {assignablePaypals.length === 0 ? (
              <p className="text-[13px] text-zinc-500">No unassigned active PayPal accounts available.</p>
            ) : (
              <>
                <div className="space-y-2">
                  {assignablePaypals.map((p) => (
                    <label key={p.id} className="flex items-center gap-3 cursor-pointer rounded-lg border border-zinc-200 px-3 py-2.5 hover:bg-zinc-50 has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50">
                      <input
                        type="radio"
                        name="paypal-assign"
                        value={p.id}
                        checked={selectedPaypalId === p.id}
                        onChange={() => setSelectedPaypalId(p.id)}
                        className="text-indigo-600"
                      />
                      <span className="text-[13px] font-medium text-zinc-800">{p.email}</span>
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
    </div>
  );
}
