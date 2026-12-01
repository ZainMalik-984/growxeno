"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, RefreshCw } from "lucide-react";

import { revealVvroPasswordAction } from "@/lib/fiverr-buyer/actions";

// Renders as flex children — parent must be a flex row with items-center and gap-3
export function RevealFiverrPassword({ accountId, hasSaved }: { accountId: string; hasSaved: boolean }) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!hasSaved) {
    return <span className="flex-1 text-[11px] italic text-zinc-300">not set</span>;
  }

  const reveal = () => {
    startTransition(async () => {
      const result = await revealVvroPasswordAction({ id: accountId });
      if (result.ok) setRevealed(result.password);
      else toast.error(result.error);
    });
  };

  if (revealed !== null) {
    return (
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
    );
  }

  return (
    <>
      <span className="flex-1 font-mono text-[14px] tracking-widest text-zinc-200 select-none">••••••••</span>
      <button
        type="button"
        onClick={reveal}
        disabled={pending}
        className="shrink-0 text-zinc-300 hover:text-zinc-600 disabled:opacity-30 transition-colors"
      >
        {pending ? <RefreshCw className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />}
      </button>
    </>
  );
}
