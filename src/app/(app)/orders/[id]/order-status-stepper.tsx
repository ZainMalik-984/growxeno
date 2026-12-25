import { ArrowRight, Check, CircleSlash, RotateCcw } from "lucide-react";

import type { OrderStatus } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";

/**
 * Where an order is in its lifecycle, at a glance (chevrons, 2026-12-25).
 * The first five steps follow the items automatically; Delivered and
 * Finalized are set by an admin. Refunded / Cancelled stops the line.
 */
const STEPS: ReadonlyArray<{ status: OrderStatus; label: string }> = [
  { status: "PENDING", label: "Pending" },
  { status: "ASSIGNED", label: "Assigned" },
  { status: "PROCESSING", label: "Processing" },
  { status: "PARTIALLY_COMPLETED", label: "Partially done" },
  { status: "COMPLETED", label: "Completed" },
  { status: "DELIVERED", label: "Delivered" },
  { status: "FINALIZED", label: "Finalized" },
];

// Arrow-shaped segments: flat start for the first, notched for the rest.
const FIRST_SHAPE = "polygon(0 0, calc(100% - 9px) 0, 100% 50%, calc(100% - 9px) 100%, 0 100%)";
const NEXT_SHAPE = "polygon(0 0, calc(100% - 9px) 0, 100% 50%, calc(100% - 9px) 100%, 0 100%, 9px 50%)";

export function OrderStatusStepper({ status }: { status: OrderStatus }) {
  const isCancelled = status === "CANCELLED";
  // In revision (2026-11-13): back at Completed until it's delivered again.
  const inRevision = status === "IN_REVISION";
  const currentIndex = isCancelled ? -1 : STEPS.findIndex((s) => s.status === (inRevision ? "COMPLETED" : status));
  const currentStep = STEPS[currentIndex];
  const nextStep = currentStep ? STEPS[currentIndex + 1] : undefined;

  return (
    <div>
      {isCancelled ? (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
          <CircleSlash aria-hidden="true" className="size-3.5" />
          This order was refunded or cancelled.
        </p>
      ) : null}
      {inRevision ? (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          <RotateCcw aria-hidden="true" className="size-3.5" />
          In revision: the customer asked for changes.
        </p>
      ) : null}

      {/* Phones: no bar, only where the order is and what comes next. */}
      {currentStep ? (
        <p className="flex items-center justify-between gap-3 text-[13px] sm:hidden">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="font-semibold text-indigo-700">{currentStep.label}</span>
            {nextStep ? (
              <>
                <ArrowRight aria-label="then" className="size-3.5 text-zinc-400" />
                <span className="text-zinc-700">{nextStep.label}</span>
              </>
            ) : null}
          </span>
          <span className="tabular-nums text-zinc-500">
            {currentIndex + 1}/{STEPS.length}
          </span>
        </p>
      ) : null}

      <ol aria-label="Order progress" className="hidden overflow-x-auto [scrollbar-width:thin] sm:flex">
        {STEPS.map((step, index) => {
          const done = currentIndex > index;
          const current = currentIndex === index;
          return (
            <li
              key={step.status}
              aria-current={current ? "step" : undefined}
              style={{ clipPath: index === 0 ? FIRST_SHAPE : NEXT_SHAPE }}
              className={cn(
                "flex h-7 min-w-max flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-4 text-xs",
                index === 0 ? "rounded-l-[6px]" : "-ml-1.5",
                current ? "bg-indigo-100 font-semibold text-indigo-700" : done ? "bg-indigo-50 font-medium text-indigo-700" : "bg-zinc-200/60 font-medium text-zinc-600",
              )}
            >
              {current ? <span aria-hidden="true" className="size-1.5 rounded-full bg-indigo-600" /> : null}
              {done ? <Check aria-hidden="true" className="size-3.5" /> : null}
              {step.label}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
