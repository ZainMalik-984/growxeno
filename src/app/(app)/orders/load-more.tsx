"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { GrowXenoLoader } from "@/components/brand/grow-xeno-loader";

/**
 * Phones only (2026-11-11): instead of the Previous / Next buttons, the next
 * page is added when the end of the list scrolls into view.
 */
export function LoadMoreOnScroll({ shown, total, nextHref, noun }: { shown: number; total: number; nextHref: string; noun: "order" | "item" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = shown < total;

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || pending) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          startTransition(() => router.replace(nextHref, { scroll: false }));
        }
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, pending, nextHref, router]);

  return (
    <div ref={sentinel} className={`px-4 py-4 text-center text-xs text-zinc-500 md:hidden ${noun === "item" ? "border-t border-zinc-100" : ""}`} aria-live="polite">
      {!hasMore ? (
        <span>
          {total === 1 ? `1 ${noun}` : `All ${total} ${noun}s`} shown
        </span>
      ) : (
        <span className="inline-flex items-center gap-2">
          {pending ? <GrowXenoLoader size="xs" label="" /> : null}
          {pending ? "Loading more…" : `Showing ${shown} of ${total}`}
        </span>
      )}
    </div>
  );
}
