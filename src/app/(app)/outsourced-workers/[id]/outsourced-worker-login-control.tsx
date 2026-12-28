"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { inviteOutsourcedWorkerToLoginAction, resendOutsourcedWorkerInviteAction } from "@/lib/outsourced-workers/actions";

const sentFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/**
 * Give this External Worker portal access — owner-directed, confirmed
 * directly (2026-10-08): "External or outsourced workers should be able
 * to login and have there own dashboard." See
 * `inviteOutsourcedWorkerToLogin` (`src/lib/outsourced-workers/service.ts`).
 *
 * Only the action (2026-12-28): the page's header already says whether they
 * are not invited, pending or set up, so this offers Invite or Resend, or
 * nothing.
 */
export function OutsourcedWorkerLoginControl({
  workerId,
  hasLogin,
  invitePending,
  invitedAt,
  email,
}: {
  workerId: string;
  hasLogin: boolean;
  invitePending: boolean;
  invitedAt: Date | null;
  email: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (action: typeof inviteOutsourcedWorkerToLoginAction) => {
    startTransition(async () => {
      const result = await action({ workerId });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  // Nothing to do once they can log in, or while there is no email to send to.
  if (hasLogin ? !invitePending : !email) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => run(hasLogin ? resendOutsourcedWorkerInviteAction : inviteOutsourcedWorkerToLoginAction)}
        disabled={pending}
      >
        {pending ? "Sending…" : hasLogin ? "Resend invitation" : "Invite to log in"}
      </Button>
      {hasLogin && invitedAt ? <span className="text-xs text-zinc-500">Sent {sentFormat.format(new Date(invitedAt))} PKT</span> : null}
    </div>
  );
}
