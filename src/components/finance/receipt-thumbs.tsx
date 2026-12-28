"use client";

import { ChevronLeft, ChevronRight, ExternalLink, ReceiptText, X } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { receiptUrl } from "@/lib/finance/receipt-rules";

/** A payment's receipt as one small thumbnail that opens the full images. */
export function ReceiptThumb({ paymentId, receiptIds, label }: { paymentId: string; receiptIds: readonly string[]; label: string }) {
  const [shown, setShown] = useState<number | null>(null);
  const titleId = useId();

  if (receiptIds.length === 0) {
    return (
      <span
        title="No receipt attached"
        className="grid size-11 shrink-0 place-items-center rounded-[10px] border border-dashed border-zinc-200 text-zinc-300"
      >
        <ReceiptText aria-hidden="true" className="size-4" />
        <span className="sr-only">No receipt attached</span>
      </span>
    );
  }

  const index = shown ?? 0;
  const url = receiptUrl(paymentId, receiptIds[index] ?? receiptIds[0]!);
  const step = (by: number) => setShown((index + by + receiptIds.length) % receiptIds.length);

  return (
    <>
      <button
        type="button"
        onClick={() => setShown(0)}
        aria-label={`Open receipt for ${label}`}
        className="relative size-11 shrink-0 overflow-hidden rounded-[10px] border border-zinc-200 bg-zinc-100 shadow-[0_1px_2px_rgba(16,24,40,0.1)] transition hover:border-indigo-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a private image served by this app */}
        <img src={receiptUrl(paymentId, receiptIds[0]!)} alt="" loading="lazy" className="size-full object-cover" />
        {receiptIds.length > 1 ? (
          <span className="absolute bottom-0 right-0 rounded-tl-[8px] bg-zinc-950/75 px-1 text-[10px] font-semibold text-white">
            {receiptIds.length}
          </span>
        ) : null}
      </button>

      {shown !== null ? (
        <Modal
          open
          onClose={() => setShown(null)}
          labelledBy={titleId}
          className="m-auto max-h-[94dvh] w-[min(94vw,720px)] rounded-[16px] border border-zinc-200 bg-white p-0 text-ink shadow-2xl backdrop:bg-zinc-950/60"
        >
          <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5">
            <h2 id={titleId} className="min-w-0 truncate text-[13px] font-semibold text-zinc-900">
              Receipt · {label}
            </h2>
            <div className="flex shrink-0 items-center gap-1">
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open in a new tab"
                className="grid size-8 place-items-center rounded-[8px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
              <Button variant="ghost" size="sm" onClick={() => setShown(null)} aria-label="Close">
                <X aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="bg-zinc-100 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private image served by this app */}
            <img src={url} alt={`Receipt ${index + 1} of ${receiptIds.length}`} className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-[8px]" />
          </div>
          {receiptIds.length > 1 ? (
            <div className="flex items-center justify-center gap-3 border-t border-zinc-100 py-2 text-xs text-zinc-600">
              <Button variant="ghost" size="sm" onClick={() => step(-1)} aria-label="Previous receipt">
                <ChevronLeft aria-hidden="true" />
              </Button>
              <span className="tabular-nums">
                {index + 1} of {receiptIds.length}
              </span>
              <Button variant="ghost" size="sm" onClick={() => step(1)} aria-label="Next receipt">
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
