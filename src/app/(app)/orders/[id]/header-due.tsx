"use client";

import { formatDeadlineDate, useNowMinute } from "@/components/ui/deadline";
import { cn } from "@/lib/utils";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

/** The deadline day beside the order's title; red once it has passed. The time is in Order details. */
export function HeaderDue({ deadline, finished, className }: { deadline: Date; finished: boolean; className?: string }) {
  const now = useNowMinute();
  const overdue = !finished && now !== null && new Date(deadline).getTime() < now;

  return (
    <span title={formatDeadlineDate(deadline)} className={cn("whitespace-nowrap text-sm", overdue ? "text-red-600" : "text-zinc-500", className)}>
      {overdue ? "Overdue " : "Due "}
      <span className={cn("font-semibold tabular-nums", overdue ? "text-red-700" : "text-zinc-800")}>{day.format(new Date(deadline))}</span>
    </span>
  );
}
