"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

export type Crumb = { label: string; href?: string };

const subscribe = () => () => {};
/** The header's empty slot (src/app/(app)/layout.tsx). Absent on the server, so nothing renders there. */
const headerSlot = () => document.getElementById("app-breadcrumbs");
const noSlot = () => null;

/**
 * The page's trail, shown in the app header rather than above the page's title (owner request, 2026-12-25). Each page
 * still declares its own items, since only it knows names like a customer's; they are portalled into the header.
 * On phones only the current page shows, as the header has little room.
 */
export function Breadcrumbs({ items }: { items: readonly Crumb[] }) {
  const slot = useSyncExternalStore(subscribe, headerSlot, noSlot);
  if (!slot || items.length === 0) return null;

  return createPortal(
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px] text-zinc-500">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className={cn("items-center gap-1.5", isLast ? "flex min-w-0" : "hidden shrink-0 sm:flex")}>
              {item.href && !isLast ? (
                <Link href={item.href} className="hover:text-zinc-900 hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span className={cn(isLast && "truncate font-medium text-zinc-900")} aria-current={isLast ? "page" : undefined}>
                  {item.label}
                </span>
              )}
              {!isLast ? <ChevronRight aria-hidden="true" className="size-3.5 text-zinc-400" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>,
    slot,
  );
}
