"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, RefreshCw, Shield } from "lucide-react";

import { generateLiveTotpAction, revealPaypalCredentialAction } from "@/lib/fiverr-buyer/actions";

type RevealField = "password" | "authMailPassword" | "totpSecret";

function CredRow({
  paypalId,
  field,
  label,
  hasSaved,
}: {
  paypalId: string;
  field: RevealField;
  label: string;
  hasSaved: boolean;
}) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reveal = () => {
    startTransition(async () => {
      const result = await revealPaypalCredentialAction({ id: paypalId, field });
      if (result.ok) setRevealed(result.value);
      else toast.error(result.error);
    });
  };

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <span className="w-[80px] shrink-0 text-[11px] text-zinc-500">{label}</span>
      {!hasSaved ? (
        <span className="flex-1 text-[11px] italic text-zinc-300">not set</span>
      ) : revealed !== null ? (
        <>
          <code className="flex-1 select-all break-all font-mono text-[11px] text-zinc-800">{revealed}</code>
          <button
            type="button"
            onClick={() => setRevealed(null)}
            className="shrink-0 text-zinc-300 hover:text-zinc-600 transition-colors"
          >
            <EyeOff className="size-3.5" />
          </button>
        </>
      ) : (
        <>
          <span className="flex-1 font-mono text-[14px] tracking-widest text-zinc-200 select-none">••••••••</span>
          <button
            type="button"
            onClick={reveal}
            disabled={pending}
            className="shrink-0 text-zinc-300 hover:text-zinc-600 disabled:opacity-30 transition-colors"
          >
            {pending
              ? <RefreshCw className="size-3.5 animate-spin" />
              : <Eye className="size-3.5" />
            }
          </button>
        </>
      )}
    </div>
  );
}

function LiveTotpRow({ paypalId, hasSaved }: { paypalId: string; hasSaved: boolean }) {
  const [result, setResult] = useState<{ code: string; secondsRemaining: number } | null>(null);
  const [pending, startTransition] = useTransition();

  const generate = () => {
    startTransition(async () => {
      const r = await generateLiveTotpAction({ id: paypalId });
      if (r.ok) setResult({ code: r.code, secondsRemaining: r.secondsRemaining });
      else toast.error(r.error);
    });
  };

  return (
    <div className="flex items-center gap-3 border-t border-zinc-100 bg-zinc-50/70 px-4 py-3">
      <span className="w-[80px] shrink-0 text-[11px] text-zinc-500">Live 2FA</span>
      <div className="flex flex-1 items-center gap-2">
        {result ? (
          <>
            <code className="font-mono text-[20px] font-bold tracking-[0.22em] text-zinc-900">
              {result.code}
            </code>
            <span className="rounded-full bg-zinc-200/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
              {result.secondsRemaining}s
            </span>
          </>
        ) : hasSaved ? null : (
          <span className="text-[11px] italic text-zinc-300">no secret</span>
        )}
      </div>
      {hasSaved && (
        <button
          type="button"
          onClick={generate}
          disabled={pending}
          className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-indigo-500 hover:text-indigo-700 disabled:opacity-30 transition-colors"
        >
          <RefreshCw className={`size-3 ${pending ? "animate-spin" : ""}`} />
          {pending ? "…" : result ? "Refresh" : "Get code"}
        </button>
      )}
    </div>
  );
}

export function CredentialsSection({
  paypalId,
  hasPassword,
  hasAuthMailPassword,
  hasTotpSecret,
  canReveal,
}: {
  paypalId: string;
  hasPassword: boolean;
  hasAuthMailPassword: boolean;
  hasTotpSecret: boolean;
  canReveal: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Shield className="size-3 text-zinc-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Credentials</span>
        </div>
        <span className="text-[10px] text-zinc-300 font-mono">AES-256-GCM</span>
      </div>

      {!canReveal ? (
        <div className="px-4 py-3 text-[12px] text-zinc-400">No permission to view credentials.</div>
      ) : (
        <>
          <div className="divide-y divide-zinc-100">
            <CredRow paypalId={paypalId} field="password" label="Password" hasSaved={hasPassword} />
            <CredRow paypalId={paypalId} field="authMailPassword" label="Auth Mail" hasSaved={hasAuthMailPassword} />
            <CredRow paypalId={paypalId} field="totpSecret" label="2FA Secret" hasSaved={hasTotpSecret} />
          </div>
          <LiveTotpRow paypalId={paypalId} hasSaved={hasTotpSecret} />
        </>
      )}
    </div>
  );
}
