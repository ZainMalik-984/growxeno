"use client";

import { X } from "lucide-react";
import { useId, type ReactNode } from "react";

import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

/** The shell the alert popups share: a bottom sheet on phones, a popup from `sm` up. */
export function OrderAlertDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  return (
    <Modal open onClose={onClose} labelledBy={titleId} className={cn(SHEET_CLASS, "text-left")}>
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-5 py-3.5">
        <h2 id={titleId} className="text-[15px] font-semibold text-zinc-900">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
    </Modal>
  );
}
