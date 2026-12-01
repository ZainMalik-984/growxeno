"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { QrCode, Trash2, Upload } from "lucide-react";
import Image from "next/image";

import { removePaypalQrCodeAction, setPaypalQrCodeAction } from "@/lib/fiverr-buyer/actions";
import { PAYPAL_QR_ACCEPT, PAYPAL_QR_MAX_BYTES } from "@/lib/fiverr-buyer/qr-storage";

export function QrCodeSection({
  paypalId,
  initialUrl,
  canManage,
}: {
  paypalId: string;
  initialUrl: string | null;
  canManage: boolean;
}) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = (file: File) => {
    if (file.size > PAYPAL_QR_MAX_BYTES) {
      toast.error("Image must be under 4 MB.");
      return;
    }
    startTransition(async () => {
      const result = await setPaypalQrCodeAction({ paypalId, file });
      if (result.ok) {
        toast.success(result.message);
        window.location.reload();
      } else {
        toast.error(result.error);
      }
    });
  };

  const handleRemove = () => {
    startTransition(async () => {
      const result = await removePaypalQrCodeAction({ paypalId });
      if (result.ok) {
        toast.success(result.message);
        setUrl(null);
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <input
        ref={inputRef}
        type="file"
        accept={PAYPAL_QR_ACCEPT}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUpload(f);
          e.target.value = "";
        }}
      />

      <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <QrCode className="size-3 text-zinc-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Auth QR Code</span>
        </div>
        {canManage && url && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={pending}
              className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-700 disabled:opacity-30 transition-colors"
            >
              <Upload className="size-3" />
              Replace
            </button>
            <button
              type="button"
              onClick={handleRemove}
              disabled={pending}
              className="flex items-center gap-1 text-[11px] text-red-400 hover:text-red-600 disabled:opacity-30 transition-colors"
            >
              <Trash2 className="size-3" />
              Remove
            </button>
          </div>
        )}
      </div>

      {url ? (
        <div className="p-4">
          <div className="inline-block rounded-lg border border-zinc-100 bg-zinc-50 p-2">
            <Image
              src={url}
              alt="PayPal authenticator QR"
              width={152}
              height={152}
              className="rounded"
              unoptimized
            />
          </div>
        </div>
      ) : canManage ? (
        <div className="flex flex-col items-start gap-2 px-4 py-4">
          <p className="text-[12px] text-zinc-400">No QR code saved yet.</p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={pending}
            className="flex items-center gap-1.5 text-[12px] text-zinc-500 underline hover:text-zinc-800 disabled:opacity-30 transition-colors"
          >
            <Upload className="size-3" />
            {pending ? "Uploading…" : "Upload image"}
          </button>
        </div>
      ) : (
        <div className="px-4 py-4 text-[12px] text-zinc-400">No QR code saved.</div>
      )}
    </div>
  );
}
