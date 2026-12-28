"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { Button, type ButtonProps } from "@/components/ui/button";
import { applyWorkerCreditAction } from "@/lib/finance/actions";
import { PayWorkerDialog, type PayWorkerDialogProps } from "./pay-worker-dialog";

/** A button that opens the payment dialog. */
export function PayWorkerButton({
  children,
  variant = "primary",
  size,
  ...dialog
}: Omit<PayWorkerDialogProps, "onClose"> & { children: ReactNode; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open ? <PayWorkerDialog {...dialog} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Pays ready tasks from credit already held, oldest first, after asking. */
export function UseCreditButton({
  outsourcedWorkerId,
  currency,
  paid,
  left,
  question,
}: {
  outsourcedWorkerId: string;
  currency: string;
  /** What the page showed it would pay; refused if that has changed. */
  paid: string[];
  left: number;
  question: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const apply = () => {
    if (!window.confirm(question)) return;
    startTransition(async () => {
      const result = await applyWorkerCreditAction({ outsourcedWorkerId, currency, mode: "lump", taskIds: [], expected: { paid, left } });
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
      router.refresh();
    });
  };
  return (
    <Button size="sm" onClick={apply} disabled={pending}>
      {pending ? "Saving…" : "Use credit"}
    </Button>
  );
}
