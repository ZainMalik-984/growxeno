"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";

import { revealVvroPasswordAction } from "@/lib/fiverr-buyer/actions";

export function RevealFiverrPassword({ accountId, hasSaved }: { accountId: string; hasSaved: boolean }) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!hasSaved) {
    return <span className="text-[12px] text-zinc-400 italic">Not set</span>;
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
      <span className="flex items-center gap-2">
        <code className="text-[13px] font-mono text-zinc-800 select-all">{revealed}</code>
        <button
          type="button"
          onClick={() => setRevealed(null)}
          className="text-[12px] text-zinc-400 underline hover:text-zinc-700"
        >
          <EyeOff className="size-3.5" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={reveal}
      disabled={pending}
      className="flex items-center gap-1 text-[12px] text-zinc-500 underline hover:text-zinc-700 disabled:opacity-50"
    >
      <Eye className="size-3.5" />
      {pending ? "Revealing…" : "Reveal"}
    </button>
  );
}
