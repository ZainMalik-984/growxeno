"use client";

import { Pencil } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import type { OrderDetail } from "@/lib/orders/queries";
import { cn } from "@/lib/utils";
import { OrderProfileForm } from "./order-profile-form";

/** Opens the order edit popup: an icon beside the page title, or "Edit" on the details card. */
export function OrderEditButton({
  variant,
  order,
  fiverrAccounts,
  canCreateCustomer,
}: {
  variant: "icon" | "button";
  order: OrderDetail;
  fiverrAccounts: ReadonlyArray<{ id: string; name: string }>;
  canCreateCustomer: boolean;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Edit order"
          title="Edit order"
          className="grid size-8 place-items-center rounded-[8px] border border-zinc-200 bg-white text-zinc-600 shadow-[0_1px_1px_rgba(16,24,40,0.03)] transition-colors hover:border-zinc-300 hover:text-zinc-900"
        >
          <Pencil aria-hidden="true" className="size-4" />
        </button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Pencil aria-hidden="true" />
          Edit
        </Button>
      )}
      {open ? (
        <Modal open onClose={() => setOpen(false)} labelledBy={titleId} className={cn(SHEET_CLASS, "overflow-hidden sm:max-w-xl")}>
          <OrderProfileForm order={order} titleId={titleId} fiverrAccounts={fiverrAccounts} canCreateCustomer={canCreateCustomer} onDone={() => setOpen(false)} />
        </Modal>
      ) : null}
    </>
  );
}
