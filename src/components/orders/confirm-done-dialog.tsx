"use client";

import { CheckCheck, ImagePlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { GrowXenoLoader } from "@/components/brand/grow-xeno-loader";
import { shrinkImage } from "@/components/orders/item-updates";
import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { ProgressBar } from "@/components/ui/progress-bar";
import { cn } from "@/lib/utils";
import { changeOrderItemStatusAction } from "@/lib/orders/actions";
import { postItemUpdateAction } from "@/lib/order-updates/actions";
import { ITEM_UPDATE_IMAGE_ACCEPT, ITEM_UPDATE_MAX_IMAGES } from "@/lib/order-updates/rules";

const ACCEPTED_TYPES = new Set(ITEM_UPDATE_IMAGE_ACCEPT.split(","));
const numberFormat = new Intl.NumberFormat("en-US");

/**
 * "Mark done" confirmation for a metric item. When the count is still short of
 * the target, marking it done records the full target as delivered (the same
 * rule for the team and the worker). The assigned worker also gets an optional
 * screenshot picker, and their Mark done is posted to the item's updates
 * (owner request, 2026-12-23).
 */
export function ConfirmDoneDialog({
  itemId,
  progressPercent,
  currentCount,
  targetCount,
  metricLabel,
  asWorker,
  onClose,
}: {
  itemId: string;
  /** Whole percent delivered so far; under 100 shows the "incomplete" warning. */
  progressPercent: number;
  currentCount: number | null;
  targetCount: number | null;
  /** e.g. "watch hours". */
  metricLabel: string | null;
  /** The assigned worker: optional screenshots, and the update is posted. */
  asWorker: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [images, setImages] = useState<Array<{ file: File; preview: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const incomplete = progressPercent < 100 && targetCount !== null;
  const imagesRef = useRef(images);
  useEffect(() => {
    imagesRef.current = images;
  }, [images]);
  useEffect(() => () => imagesRef.current.forEach((image) => URL.revokeObjectURL(image.preview)), []);

  const addFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((file) => ACCEPTED_TYPES.has(file.type));
    if (files.length === 0) return;
    const room = ITEM_UPDATE_MAX_IMAGES - images.length;
    if (room <= 0 || files.length > room) toast.error(`Up to ${ITEM_UPDATE_MAX_IMAGES} screenshots.`);
    if (room <= 0) return;
    const shrunk = await Promise.all(files.slice(0, room).map(shrinkImage));
    setImages((current) => [...current, ...shrunk.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const removeImage = (index: number) => {
    setImages((current) => {
      URL.revokeObjectURL(current[index].preview);
      return current.filter((_, i) => i !== index);
    });
  };

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      try {
        if (asWorker) {
          // The update first: the count may only be set while the task is still open.
          const form = new FormData();
          form.set("itemId", itemId);
          form.set("body", "Marked as done.");
          if (incomplete && targetCount !== null) form.set("count", String(targetCount));
          for (const image of images) form.append("images", image.file);
          const posted = await postItemUpdateAction(form);
          if (!posted.ok) {
            setError(posted.error);
            return;
          }
        }
        const result = await changeOrderItemStatusAction({ itemId, status: "DONE", forceComplete: incomplete });
        if (!result.ok) {
          setError(result.error);
          router.refresh();
          return;
        }
        toast.success(asWorker ? "Task completed." : result.message);
        onClose();
        router.refresh();
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  };

  const percent = Math.min(100, Math.max(0, progressPercent));
  return (
    <Modal open onClose={pending ? () => undefined : onClose} labelledBy="confirm-done-title" className={cn(SHEET_CLASS, "sm:max-w-md")}>
      <div className="px-5 pb-5 pt-5 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCheck aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 id="confirm-done-title" className="text-[16px] font-semibold leading-snug text-zinc-900">
              Mark this task done?
            </h2>
            <p className="mt-0.5 text-[13px] text-zinc-500">The team checks it and accepts the delivery.</p>
          </div>
        </div>

        {incomplete && targetCount !== null ? (
          <div className="mt-4 rounded-[12px] bg-amber-50/70 p-3.5 ring-1 ring-inset ring-amber-200/70">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-medium text-amber-900">Not at the target yet</span>
              <span className="tabular-nums text-amber-800">
                {numberFormat.format(currentCount ?? 0)} of {numberFormat.format(targetCount)}
                {metricLabel ? ` ${metricLabel}` : ""} · {percent}%
              </span>
            </div>
            <ProgressBar percent={percent} className="mt-2 bg-amber-100" />
            <p className="mt-2 text-xs leading-relaxed text-amber-800/90">
              Marking it done records the full {numberFormat.format(targetCount)} as delivered.
            </p>
          </div>
        ) : null}

        {asWorker ? (
          <div className="mt-4">
            <p className="text-[13px] font-medium text-zinc-800">
              Screenshot <span className="font-normal text-zinc-400">· optional</span>
            </p>
            <input
              ref={fileInput}
              type="file"
              accept={ITEM_UPDATE_IMAGE_ACCEPT}
              multiple
              className="sr-only"
              id="confirm-done-images"
              onChange={(event) => void addFiles(event.target.files)}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {images.map((image, index) => (
                <span key={image.preview} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.preview} alt={`Screenshot ${index + 1}`} className="size-16 rounded-[10px] object-cover ring-1 ring-zinc-200" />
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label={`Remove screenshot ${index + 1}`}
                    className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-zinc-900 text-white"
                  >
                    <X aria-hidden="true" className="size-3" />
                  </button>
                </span>
              ))}
              {images.length < ITEM_UPDATE_MAX_IMAGES ? (
                <label
                  htmlFor="confirm-done-images"
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-zinc-300 text-[13px] font-medium text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-800",
                    images.length === 0 ? "h-16 w-full" : "size-16 flex-col gap-0.5 text-[11px]",
                  )}
                >
                  <ImagePlus aria-hidden="true" className="size-[18px]" />
                  {images.length === 0 ? "Add a screenshot" : "Add"}
                </label>
              ) : null}
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">Posted in the task&apos;s updates for the team.</p>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-3 text-[13px] text-red-600">
            {error}
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="h-10 rounded-[10px] text-sm font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 disabled:opacity-50"
          >
            Not yet
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={pending}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {pending ? <GrowXenoLoader size="xs" variant="light" label="" /> : <CheckCheck aria-hidden="true" className="size-4" />}
            {pending ? "Saving…" : "Mark done"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
