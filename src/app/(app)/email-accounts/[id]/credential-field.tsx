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
    <div>
      {/* compact header row */}
      <div className="flex items-center gap-3 py-2.5">
        {/* status dot */}
        <span
          className={`size-2 shrink-0 rounded-full ${hasSaved ? "bg-emerald-500" : "bg-zinc-300"}`}
        />

        {/* label + status */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="text-[13px] font-medium text-ink">{label}</span>
          <span className={`text-[11px] ${hasSaved ? "text-emerald-600" : "text-zinc-400"}`}>
            {hasSaved ? "saved" : "not set"}
          </span>
        </div>

        {/* actions */}
        <div className="flex shrink-0 items-center gap-3">
          {canReveal && hasSaved && !revealed && !editing && (
            <button
              type="button"
              onClick={reveal}
              disabled={pending}
              className="text-[12px] text-zinc-500 hover:text-ink disabled:opacity-40"
            >
              {pending ? "…" : "Reveal"}
            </button>
          )}
          {revealed && (
            <button
              type="button"
              onClick={() => setRevealed(null)}
              className="text-[12px] text-zinc-500 hover:text-ink"
            >
              Hide
            </button>
          )}
          {canManage && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-[12px] text-zinc-500 hover:text-ink"
            >
              {hasSaved ? "Replace" : "Set"}
            </button>
          )}
          {canManage && hasSaved && !editing && (
            <button
              type="button"
              onClick={clear}
              disabled={pending}
              className="text-[12px] text-red-400 hover:text-red-600 disabled:opacity-40"
            >
              Clear
            </button>
          )}
          {editing && (
            <button
              type="button"
              onClick={() => { setEditing(false); setInputValue(""); }}
              className="text-[12px] text-zinc-400 hover:text-ink"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* revealed value */}
      {revealed && (
        <div className="mb-2 ml-5 rounded-lg bg-zinc-50 px-3 py-2">
          <code className="whitespace-pre-wrap break-all text-[12px] text-ink">{revealed}</code>
        </div>
      )}

      {/* inline edit panel */}
      {editing && (
        <div className="mb-2 ml-5 space-y-2">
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
            <Button type="button" size="sm" variant="primary" onClick={save} disabled={pending || !inputValue.trim()}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              size="sm"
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
