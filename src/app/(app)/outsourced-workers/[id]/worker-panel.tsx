import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PHONE_FLUSH } from "@/components/ui/card";
import { SURFACE_CLASS } from "@/components/ui/page";
import { cn } from "@/lib/utils";

/**
 * A titled panel on the worker's page. The body decides its own padding, so
 * lists and hairlines run edge to edge; on phones the panel does too.
 */
export function WorkerPanel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={cn(SURFACE_CLASS, PHONE_FLUSH, "overflow-hidden")}>
      <div className="px-5 py-4 sm:px-6">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-zinc-900">{title}</h2>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
        {description ? <p className="max-w-prose text-[13px] text-zinc-500">{description}</p> : null}
      </div>
      <div className="border-t border-zinc-100">{children}</div>
    </section>
  );
}

/** A quiet link in a panel's corner or foot, to the full list elsewhere. */
export function PanelLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="-mr-2 inline-flex h-8 items-center gap-1 rounded-[8px] px-2 text-[13px] font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
    >
      {children}
      <ArrowUpRight aria-hidden="true" className="size-3.5" />
    </Link>
  );
}
