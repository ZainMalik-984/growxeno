"use client";

import { ImagePlus, X } from "lucide-react";
import { useState, type DragEvent } from "react";

import { MAX_RECEIPTS, RECEIPT_ACCEPT, receiptUrl } from "@/lib/finance/receipt-rules";
import { cn } from "@/lib/utils";

/** A screenshot chosen in the dialog and not uploaded yet. */
export type PickedReceipt = { key: string; file: File; url: string };

/** The images in a paste or a drop. Pasted screenshots often all arrive as "image.png". */
export function imageFiles(list: FileList | undefined): File[] {
  return Array.from(list ?? [])
    .filter((file) => file.type.startsWith("image/"))
    .map((file, index) =>
      file.name && file.name !== "image.png" ? file : new File([file], `receipt-${Date.now()}-${index}.png`, { type: file.type }),
    );
}

/**
 * Receipt screenshots on a payment: choose, drop or paste (the dialog handles
 * paste), with the ones already saved alongside the new ones.
 */
export function ReceiptField({
  paymentId,
  saved,
  picked,
  onAdd,
  onRemovePicked,
  onRemoveSaved,
}: {
  paymentId?: string;
  saved: readonly string[];
  picked: readonly PickedReceipt[];
  onAdd: (files: File[]) => void;
  onRemovePicked: (key: string) => void;
  onRemoveSaved: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const count = saved.length + picked.length;

  const drop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setOver(false);
    onAdd(imageFiles(event.dataTransfer.files));
  };

  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-zinc-700">
        Receipt screenshot <span className="font-normal text-zinc-400">· optional, up to {MAX_RECEIPTS}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {saved.map((id, index) => (
          <Thumb key={id} src={receiptUrl(paymentId!, id)} name={`receipt ${index + 1}`} onRemove={() => onRemoveSaved(id)} />
        ))}
        {picked.map((receipt, index) => (
          <Thumb key={receipt.key} src={receipt.url} name={`receipt ${saved.length + index + 1}`} onRemove={() => onRemovePicked(receipt.key)} />
        ))}
        {count < MAX_RECEIPTS ? (
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed px-3 text-center text-xs transition-colors focus-within:ring-4 focus-within:ring-indigo-500/20",
              count === 0 ? "h-20 w-full flex-col" : "size-20 flex-col",
              over ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-zinc-300 bg-zinc-50/60 text-zinc-500 hover:border-indigo-300 hover:bg-indigo-50/40",
            )}
          >
            <ImagePlus aria-hidden="true" className="size-4" />
            <span>{count === 0 ? "Add a screenshot: choose, drop, or paste with Ctrl+V" : "Add"}</span>
            <input
              type="file"
              accept={RECEIPT_ACCEPT}
              multiple
              aria-label="Add receipt screenshot"
              className="sr-only"
              onChange={(event) => {
                onAdd(imageFiles(event.target.files ?? undefined));
                event.target.value = "";
              }}
            />
          </label>
        ) : null}
      </div>
    </div>
  );
}

function Thumb({ src, name, onRemove }: { src: string; name: string; onRemove: () => void }) {
  return (
    <div className="relative size-20 overflow-hidden rounded-[10px] border border-zinc-200 bg-zinc-100 shadow-[0_1px_2px_rgba(16,24,40,0.08)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private image served by this app, or a local preview */}
      <img src={src} alt={name} className="size-full object-cover" />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-zinc-950/70 text-white hover:bg-zinc-950"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  );
}
