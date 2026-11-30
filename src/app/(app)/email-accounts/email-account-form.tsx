"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { createEmailAccountAction, updateEmailAccountAction } from "@/lib/email-accounts/actions";

export type EmailAccountOption = { id: string; email: string };

export function EmailAccountForm({
  mode,
  accountId,
  initial,
  emailAccountOptions,
  canManage = true,
}: {
  mode: "create" | "edit";
  accountId?: string;
  initial?: { email: string; phone: string | null; notes: string | null; recoveryEmailId: string | null };
  emailAccountOptions: EmailAccountOption[];
  canManage?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [recoveryEmailId, setRecoveryEmailId] = useState(initial?.recoveryEmailId ?? "");
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    setError(undefined);
    startTransition(async () => {
      const payload = {
        email: email.trim(),
        phone: phone.trim() || undefined,
        notes: notes.trim() || undefined,
        recoveryEmailId: recoveryEmailId || undefined,
      };

      const result =
        mode === "create"
          ? await createEmailAccountAction(payload)
          : await updateEmailAccountAction({ accountId: accountId!, ...payload });

      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(result.message);
      if (mode === "create" && "accountId" in result) {
        router.push(`/email-accounts/${result.accountId}`);
      } else {
        router.refresh();
      }
    });
  };

  const isCreate = mode === "create";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label="Email address" htmlFor="ea-email">
          <Input
            id="ea-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!canManage}
          />
        </Field>

        <Field label="Phone number" htmlFor="ea-phone" hint="Optional. Recovery phone number associated with this account.">
          <Input
            id="ea-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={!canManage}
            placeholder="+1 234 567 8900"
          />
        </Field>

        <Field label="Recovery email" htmlFor="ea-recovery" hint="Optional. Must be an existing email account.">
          <Select
            id="ea-recovery"
            value={recoveryEmailId}
            onChange={(e) => setRecoveryEmailId(e.target.value)}
            disabled={!canManage}
          >
            <option value="">— none —</option>
            {emailAccountOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.email}
              </option>
            ))}
          </Select>
        </Field>

        <div className="sm:col-span-2">
          <Field label="Notes" htmlFor="ea-notes" hint="Optional.">
            <Textarea
              id="ea-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canManage}
            />
          </Field>
        </div>
      </div>

      {error ? <p role="alert" className="text-[13px] text-red-600">{error}</p> : null}

      {canManage && (
        <div className={isCreate ? "" : "flex justify-end pt-1"}>
          <Button type="button" variant="primary" onClick={submit} disabled={pending || !email.trim()}>
            {pending ? (isCreate ? "Adding…" : "Saving…") : isCreate ? "Add account" : "Save changes"}
          </Button>
        </div>
      )}
    </div>
  );
}
