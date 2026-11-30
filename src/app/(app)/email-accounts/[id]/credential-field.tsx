"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { clearCredentialAction, revealCredentialAction, setCredentialAction } from "@/lib/email-accounts/actions";
import type { CredentialField as CredentialFieldKey } from "@/lib/email-accounts/service";

export function CredentialField({
  accountId,
  field,
  label,
  hint,
  multiline = false,
  hasSaved,
  canManage,
  canReveal,
}: {
  accountId: string;
  field: CredentialFieldKey;
  label: string;
  hint?: string;
  multiline?: boolean;
  hasSaved: boolean;
  canManage: boolean;
  canReveal: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [revealed, setRevealed] = useState<string | null>(null);

  const save = () => {
    if (!inputValue.trim()) return;
    startTransition(async () => {
      const result = await setCredentialAction({ accountId, field, value: inputValue.trim() });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(`${label} saved`);
      setEditing(false);
      setInputValue("");
      setRevealed(null);
    });
  };

  const reveal = () => {
    startTransition(async () => {
      const result = await revealCredentialAction({ accountId, field });
      if (!result.ok) { toast.error(result.error); return; }
      setRevealed(result.value);
    });
  };

  const clear = () => {
    if (!confirm(`Clear the saved ${label.toLowerCase()}? This cannot be undone.`)) return;
    startTransition(async () => {
      const result = await clearCredentialAction({ accountId, field });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(`${label} cleared`);
      setRevealed(null);
    });
  };

  const inputId = `cred-${field}`;

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/40">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-ink">{label}</span>
          <span className={`inline-block h-2 w-2 rounded-full ${hasSaved ? "bg-green-500" : "bg-zinc-300"}`} />
          <span className="text-[11px] text-ink-muted">{hasSaved ? "saved" : "not set"}</span>
        </div>
        <div className="flex gap-2">
          {canReveal && hasSaved && !revealed && (
            <button
              type="button"
              onClick={reveal}
              disabled={pending}
              className="text-[12px] text-ink-muted underline hover:text-ink disabled:opacity-50"
            >
              {pending ? "…" : "Reveal"}
            </button>
          )}
          {revealed && (
            <button
              type="button"
              onClick={() => setRevealed(null)}
              className="text-[12px] text-ink-muted underline hover:text-ink"
            >
              Hide
            </button>
          )}
          {canManage && hasSaved && (
            <button
              type="button"
              onClick={clear}
              disabled={pending}
              className="text-[12px] text-red-500 underline hover:text-red-700 disabled:opacity-50"
            >
              Clear
            </button>
          )}
          {canManage && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-[12px] text-ink-muted underline hover:text-ink"
            >
              {hasSaved ? "Replace" : "Set"}
            </button>
          )}
        </div>
      </div>

      {revealed && (
        <div className="mb-3 rounded bg-white p-2.5 dark:bg-zinc-900">
          <code className="whitespace-pre-wrap break-all text-[12px] text-ink">{revealed}</code>
        </div>
      )}

      {editing && (
        <div className="space-y-2">
          <Field label="" htmlFor={inputId} hint={hint}>
            {multiline ? (
              <Textarea
                id={inputId}
                rows={4}
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={`Paste ${label.toLowerCase()} here…`}
              />
            ) : (
              <Input
                id={inputId}
                type="password"
                autoComplete="new-password"
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={`Enter ${label.toLowerCase()}…`}
              />
            )}
          </Field>
          <div className="flex gap-2">
            <Button type="button" variant="primary" onClick={save} disabled={pending || !inputValue.trim()}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => { setEditing(false); setInputValue(""); }}
              disabled={pending}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
