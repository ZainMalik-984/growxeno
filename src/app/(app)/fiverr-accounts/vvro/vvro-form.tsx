"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createVvroAccountAction, updateVvroAccountAction } from "@/lib/fiverr-buyer/actions";

type Props =
  | { mode: "create" }
  | {
      mode: "edit";
      accountId: string;
      initial: { label: string; fiverrEmail: string };
    };

export function VvroForm(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [label, setLabel] = useState(props.mode === "edit" ? props.initial.label : "");
  const [fiverrEmail, setFiverrEmail] = useState(props.mode === "edit" ? props.initial.fiverrEmail : "");
  const [fiverrPassword, setFiverrPassword] = useState("");
  const [error, setError] = useState<string | undefined>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      if (props.mode === "create") {
        const result = await createVvroAccountAction({
          label,
          fiverrEmail,
          fiverrPassword: fiverrPassword || undefined,
        });
        if (result.ok) {
          toast.success(result.message);
          router.push(`/fiverr-accounts/vvro/${result.id}`);
        } else {
          setError(result.error);
        }
      } else {
        const result = await updateVvroAccountAction({
          id: props.accountId,
          label,
          fiverrEmail,
          fiverrPassword: fiverrPassword || undefined,
        });
        if (result.ok) {
          toast.success(result.message);
        } else {
          setError(result.error);
        }
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Label" htmlFor="vvro-label" required>
        <Input
          id="vvro-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="e.g. VVRO-01"
          required
        />
      </Field>

      <Field label="Fiverr Email" htmlFor="vvro-fiverr-email" required>
        <Input
          id="vvro-fiverr-email"
          type="email"
          value={fiverrEmail}
          onChange={(e) => setFiverrEmail(e.target.value)}
          placeholder="buyer@example.com"
          required
        />
      </Field>

      <Field
        label={props.mode === "edit" ? "Fiverr Password (leave blank to keep current)" : "Fiverr Password"}
        htmlFor="vvro-fiverr-password"
      >
        <Input
          id="vvro-fiverr-password"
          type="password"
          autoComplete="new-password"
          value={fiverrPassword}
          onChange={(e) => setFiverrPassword(e.target.value)}
          placeholder={props.mode === "edit" ? "Enter new password to change…" : "Password"}
        />
      </Field>

      {error && (
        <p role="alert" className="text-[13px] text-red-600">
          {error}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={pending || !label.trim() || !fiverrEmail.trim()}>
        {pending ? "Saving…" : props.mode === "create" ? "Create VVRO" : "Save changes"}
      </Button>
    </form>
  );
}
