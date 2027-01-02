"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { raiseOrderAlertAction } from "@/lib/orders/actions";
import { ALERT_LEVEL_LABELS, ALERT_LEVELS, ALERT_MAX_TEXT, DEFAULT_ALERT_LEVEL, type OrderAlertRow, type OrderAlertViewer } from "@/lib/orders/alert-rules";
import { ALERT_TONE } from "@/lib/orders/alert-tone";
import { cn } from "@/lib/utils";

type Audience = OrderAlertRow["audience"];

/**
 * Add an alert, or save a new version of one (`editing`). The audience is always
 * asked for, and nothing is preselected on a new alert (owner request, 2026-12-31).
 */
export function OrderAlertForm({
  orderId,
  editing,
  openAlerts,
  viewers,
  onDone,
}: {
  orderId: string;
  /** The alert as it was when the dialog opened: a later refresh must not swap it. */
  editing: OrderAlertRow | null;
  openAlerts: readonly OrderAlertRow[];
  viewers: readonly OrderAlertViewer[];
  onDone: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [body, setBody] = useState(editing?.body ?? "");
  const [audience, setAudience] = useState<Audience | null>(editing?.audience ?? null);
  const [level, setLevel] = useState(editing?.level ?? DEFAULT_ALERT_LEVEL);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // One open alert per audience. The one being updated keeps its own choice.
  const taken = (choice: Audience) => choice !== editing?.audience && openAlerts.some((alert) => alert.audience === choice);
  const ready = body.trim() !== "" && audience !== null && !taken(audience);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await raiseOrderAlertAction({ orderId, body, audience, level, replacesAlertId: editing?.id ?? null });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(result.message);
        onDone();
        router.refresh();
      } catch {
        setError("Couldn't save it. Check your connection and try again.");
      }
    });
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <label htmlFor={`${id}-body`} className="block text-[13px] font-medium text-zinc-700">
          What needs attention?
        </label>
        <Textarea
          id={`${id}-body`}
          rows={3}
          autoFocus
          value={body}
          maxLength={ALERT_MAX_TEXT}
          onChange={(event) => setBody(event.target.value)}
          className="mt-1.5 resize-y"
        />
        <p className="mt-1 text-right text-[11px] tabular-nums text-zinc-400">
          {body.length}/{ALERT_MAX_TEXT}
        </p>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-zinc-700">Level</legend>
        <div className="grid grid-cols-3 gap-2">
          {ALERT_LEVELS.map((choice) => {
            const tone = ALERT_TONE[choice];
            const Icon = tone.icon;
            return (
              <label
                key={choice}
                className={cn(
                  "flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border text-[13px] font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500",
                  level === choice ? cn(tone.box, tone.text) : "border-zinc-200 text-zinc-600 hover:border-zinc-300",
                )}
              >
                <input type="radio" name={`${id}-level`} checked={level === choice} onChange={() => setLevel(choice)} className="sr-only" />
                <Icon aria-hidden="true" className={cn("size-4", tone.mark)} />
                {ALERT_LEVEL_LABELS[choice]}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[13px] font-medium text-zinc-700">Who should see this?</legend>
        <AudienceChoice
          name={`${id}-audience`}
          title="Internal only"
          checked={audience === "INTERNAL"}
          disabled={taken("INTERNAL")}
          onSelect={() => setAudience("INTERNAL")}
        >
          Admins and employees.
        </AudienceChoice>
        <AudienceChoice
          name={`${id}-audience`}
          title="All, including outsourced workers"
          checked={audience === "ALL"}
          disabled={taken("ALL")}
          onSelect={() => setAudience("ALL")}
        >
          {viewers.length === 0 ? (
            <span className="block">No worker yet. Whoever is assigned later will see it.</span>
          ) : (
            viewers.map((viewer) => (
              <span key={viewer.id} className="block break-words">
                {viewer.name}
                {viewer.canSignIn ? null : <span className="font-medium text-amber-700"> (cannot sign in, will not see it)</span>}
              </span>
            ))
          )}
          <span className="mt-1 block">Workers read this text. Leave out prices, customer details and anything about other workers.</span>
        </AudienceChoice>
      </fieldset>

      {error ? (
        <p role="alert" className="text-[13px] text-red-600">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!ready || pending}>
          {pending ? "Saving…" : editing ? "Save update" : "Save alert"}
        </Button>
      </div>
    </form>
  );
}

function AudienceChoice({
  name,
  title,
  checked,
  disabled,
  onSelect,
  children,
}: {
  name: string;
  title: string;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex gap-2.5 rounded-[10px] border px-3 py-2.5",
        checked ? "border-indigo-500 bg-indigo-50/60" : "border-zinc-200",
        disabled ? "opacity-60" : "cursor-pointer",
      )}
    >
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="mt-0.5 size-4 shrink-0 accent-indigo-600" />
      <span className="min-w-0 text-xs text-zinc-500">
        <span className="block text-[13px] font-semibold text-zinc-900">{title}</span>
        {disabled ? <span className="block">Already has an open alert. Use Update on it.</span> : children}
      </span>
    </label>
  );
}
