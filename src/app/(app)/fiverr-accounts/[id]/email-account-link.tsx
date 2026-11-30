"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { linkFiverrAccountAction } from "@/lib/email-accounts/actions";

export function EmailAccountLink({
  fiverrAccountId,
  current,
  options,
}: {
  fiverrAccountId: string;
  current: { id: string; email: string } | null;
  options: Array<{ id: string; email: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState(current?.id ?? "");

  const save = () => {
    startTransition(async () => {
      const result = await linkFiverrAccountAction({
        fiverrAccountId,
        emailAccountId: selected || null,
      });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(result.message);
      router.refresh();
    });
  };

  const unchanged = selected === (current?.id ?? "");

  return (
    <div className="space-y-3">
      {current && (
        <p className="text-[13px] text-ink-muted">
          Currently linked:{" "}
          <Link href={`/email-accounts/${current.id}`} className="font-medium text-ink hover:underline">
            {current.email}
          </Link>
        </p>
      )}
      <div className="flex items-center gap-3">
        <Select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="max-w-xs"
        >
          <option value="">— none —</option>
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.email}
            </option>
          ))}
        </Select>
        <Button type="button" variant="primary" onClick={save} disabled={pending || unchanged}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
