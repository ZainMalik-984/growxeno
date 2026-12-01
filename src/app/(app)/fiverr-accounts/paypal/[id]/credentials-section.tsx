"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, RefreshCw } from "lucide-react";

import { generateLiveTotpAction, revealPaypalCredentialAction } from "@/lib/fiverr-buyer/actions";

type RevealField = "password" | "authMailPassword" | "totpSecret";

function CredentialRevealButton({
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

  if (!hasSaved) {
    return (
      <div className="flex items-center justify-between py-3">
        <span className="text-[13px] text-zinc-500">{label}</span>
        <span className="text-[12px] text-zinc-400 italic">Not set</span>
      </div>
    );
  }

  const reveal = () => {
    startTransition(async () => {
      const result = await revealPaypalCredentialAction({ id: paypalId, field });
      if (result.ok) setRevealed(result.value);
      else toast.error(result.error);
    });
  };

  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-[13px] text-zinc-700">{label}</span>
      {revealed !== null ? (
        <span className="flex items-center gap-2">
          <code className="select-all font-mono text-[13px] text-zinc-800">{revealed}</code>
          <button
            type="button"
            onClick={() => setRevealed(null)}
            className="text-zinc-400 hover:text-zinc-700"
            aria-label="Hide"
          >
            <EyeOff className="size-3.5" />
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={reveal}
          disabled={pending}
          className="flex items-center gap-1 text-[12px] text-zinc-500 underline hover:text-zinc-700 disabled:opacity-50"
        >
          <Eye className="size-3.5" />
          {pending ? "Revealing…" : "Reveal"}
        </button>
      )}
    </div>
  );
}

function LiveTotpButton({ paypalId, hasSaved }: { paypalId: string; hasSaved: boolean }) {
  const [result, setResult] = useState<{ code: string; secondsRemaining: number } | null>(null);
  const [pending, startTransition] = useTransition();

  if (!hasSaved) {
    return (
      <div className="flex items-center justify-between py-3">
        <span className="text-[13px] text-zinc-500">Live 2FA Code</span>
        <span className="text-[12px] text-zinc-400 italic">No TOTP secret saved</span>
      </div>
    );
  }

  const generate = () => {
    startTransition(async () => {
      const r = await generateLiveTotpAction({ id: paypalId });
      if (r.ok) setResult({ code: r.code, secondsRemaining: r.secondsRemaining });
      else toast.error(r.error);
    });
  };

  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-[13px] text-zinc-700">Live 2FA Code</span>
      <span className="flex items-center gap-3">
        {result && (
          <span className="flex items-center gap-2">
            <code className="select-all font-mono text-[18px] font-bold tracking-widest text-zinc-900">
              {result.code}
            </code>
            <span className="text-[11px] text-zinc-400">{result.secondsRemaining}s</span>
          </span>
        )}
        <button
          type="button"
          onClick={generate}
          disabled={pending}
          className="flex items-center gap-1 text-[12px] text-indigo-600 underline hover:text-indigo-800 disabled:opacity-50"
        >
          <RefreshCw className="size-3.5" />
          {pending ? "Generating…" : result ? "Refresh" : "Get code"}
        </button>
      </span>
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
  if (!canReveal) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 px-5 py-3">
          <h2 className="text-[13px] font-semibold text-ink">Credentials</h2>
        </div>
        <div className="px-5 py-4 text-[13px] text-zinc-500">You do not have permission to view credentials.</div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <h2 className="text-[13px] font-semibold text-ink">Credentials</h2>
        <span className="flex items-center gap-1 text-[11px] text-zinc-400">
          <svg viewBox="0 0 16 16" className="size-3" fill="none">
            <rect x="3" y="7" width="10" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          AES-256-GCM encrypted
        </span>
      </div>
      <div className="divide-y divide-zinc-100 px-5">
        <CredentialRevealButton paypalId={paypalId} field="password" label="Password" hasSaved={hasPassword} />
        <CredentialRevealButton paypalId={paypalId} field="authMailPassword" label="Auth Mail Password" hasSaved={hasAuthMailPassword} />
        <CredentialRevealButton paypalId={paypalId} field="totpSecret" label="2FA Secret" hasSaved={hasTotpSecret} />
        <LiveTotpButton paypalId={paypalId} hasSaved={hasTotpSecret} />
      </div>
    </div>
  );
}
