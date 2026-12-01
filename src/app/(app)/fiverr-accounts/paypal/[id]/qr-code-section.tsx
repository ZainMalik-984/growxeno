"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { QrCode, Trash2, Upload } from "lucide-react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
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
        // Reload to get the new URL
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
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="border-b border-zinc-100 px-5 py-3">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <QrCode className="size-3.5" />
          Authentication QR Code
        </h2>
      </div>
      <div className="p-5">
        {url ? (
          <div className="space-y-3">
            <div className="inline-block rounded-lg border border-zinc-200 bg-zinc-50 p-2">
              <Image
                src={url}
                alt="PayPal authenticator QR code"
                width={200}
                height={200}
                className="rounded"
                unoptimized
              />
            </div>
            {canManage && (
              <div className="flex gap-2">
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
                <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={pending}>
                  <Upload className="size-3.5" />
                  Replace
                </Button>
                <Button variant="destructive" size="sm" onClick={handleRemove} disabled={pending}>
                  <Trash2 className="size-3.5" />
                  Remove
                </Button>
              </div>
            )}
          </div>
        ) : (
          canManage ? (
            <div className="space-y-3">
              <p className="text-[13px] text-zinc-500">No QR code saved. Upload the authenticator QR code image for this PayPal account.</p>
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
              <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={pending}>
                <Upload className="size-3.5" />
                {pending ? "Uploading…" : "Upload QR code"}
              </Button>
            </div>
          ) : (
            <p className="text-[13px] text-zinc-400">No QR code saved.</p>
          )
        )}
      </div>
    </div>
  );
}
