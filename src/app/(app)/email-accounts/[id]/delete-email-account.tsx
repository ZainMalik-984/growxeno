"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { deleteEmailAccountAction } from "@/lib/email-accounts/actions";

export function DeleteEmailAccount({ accountId, email }: { accountId: string; email: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const handleDelete = () => {
    if (!confirm(`Delete "${email}" and all its stored credentials? This cannot be undone.`)) return;
    startTransition(async () => {
      const result = await deleteEmailAccountAction({ accountId });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Email account deleted");
      router.push("/email-accounts");
    });
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <p className="text-[13px] text-ink-muted">
        Permanently delete this account and all saved credentials. Linked Fiverr accounts will be unlinked.
      </p>
      <Button type="button" variant="danger" onClick={handleDelete} disabled={pending}>
        {pending ? "Deleting…" : "Delete account"}
      </Button>
    </div>
  );
}
