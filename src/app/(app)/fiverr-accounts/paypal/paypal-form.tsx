"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createPaypalAccountAction, updatePaypalAccountAction } from "@/lib/fiverr-buyer/actions";

type Props =
  | { mode: "create" }
  | {
      mode: "edit";
      accountId: string;
      initial: { email: string; authMailEmail: string };
    };

export function PaypalForm(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState(props.mode === "edit" ? props.initial.email : "");
  const [authMailEmail, setAuthMailEmail] = useState(props.mode === "edit" ? props.initial.authMailEmail : "");
  const [password, setPassword] = useState("");
  const [authMailPassword, setAuthMailPassword] = useState("");
  const [totpSecret, setTotpSecret] = useState("");
  const [error, setError] = useState<string | undefined>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      if (props.mode === "create") {
        const result = await createPaypalAccountAction({
          email,
          authMailEmail: authMailEmail || undefined,
          password: password || undefined,
          authMailPassword: authMailPassword || undefined,
          totpSecret: totpSecret || undefined,
        });
        if (result.ok) {
          toast.success(result.message);
          router.push(`/fiverr-accounts/paypal/${result.id}`);
        } else {
          setError(result.error);
        }
      } else {
        const result = await updatePaypalAccountAction({
          id: props.accountId,
          email,
          authMailEmail: authMailEmail || undefined,
          password: password || undefined,
          authMailPassword: authMailPassword || undefined,
          totpSecret: totpSecret || undefined,
        });
        if (result.ok) {
          toast.success(result.message);
          setPassword("");
          setAuthMailPassword("");
          setTotpSecret("");
        } else {
          setError(result.error);
        }
      }
    });
  };

  const isEdit = props.mode === "edit";
  const placeholder = isEdit ? "Enter new value to change…" : "";

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="PayPal Email" htmlFor="pp-email" required>
        <Input
          id="pp-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>

      <Field label={isEdit ? "Password (leave blank to keep)" : "Password"} htmlFor="pp-password">
        <Input
          id="pp-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={placeholder}
        />
      </Field>

      <Field label="Auth Mail Email" htmlFor="pp-auth-mail-email">
        <Input
          id="pp-auth-mail-email"
          type="email"
          value={authMailEmail}
          onChange={(e) => setAuthMailEmail(e.target.value)}
          placeholder="recovery@example.com"
        />
      </Field>

      <Field label={isEdit ? "Auth Mail Password (leave blank to keep)" : "Auth Mail Password"} htmlFor="pp-auth-mail-password">
        <Input
          id="pp-auth-mail-password"
          type="password"
          autoComplete="new-password"
          value={authMailPassword}
          onChange={(e) => setAuthMailPassword(e.target.value)}
          placeholder={placeholder}
        />
      </Field>

      <Field label={isEdit ? "2FA Secret (leave blank to keep)" : "2FA Secret"} htmlFor="pp-totp" hint="The base32 key shown when setting up 2FA (not a one-time code)">
        <Input
          id="pp-totp"
          value={totpSecret}
          onChange={(e) => setTotpSecret(e.target.value)}
          placeholder={isEdit ? placeholder : "JBSWY3DPEHPK3PXP"}
          className="font-mono"
        />
      </Field>

      {error && (
        <p role="alert" className="text-[13px] text-red-600">
          {error}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={pending || !email.trim()}>
        {pending ? "Saving…" : isEdit ? "Save changes" : "Create PayPal account"}
      </Button>
    </form>
  );
}
