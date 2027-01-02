/**
 * How each alert level looks, the same wherever an alert shows. The icon's shape
 * differs too, so a level never rests on colour alone.
 */
import { Info, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";

import type { OrderAlertLevel } from "@/generated/prisma/client";

export const ALERT_TONE: Record<
  OrderAlertLevel,
  { icon: LucideIcon; box: string; chip: string; ring: string; mark: string; text: string; muted: string; dot: string }
> = {
  INFO: {
    icon: Info,
    box: "border-sky-300/80 bg-sky-50",
    chip: "text-sky-800 ring-sky-200",
    ring: "ring-sky-200",
    mark: "text-sky-600",
    text: "text-sky-950",
    muted: "text-sky-900/70",
    dot: "bg-sky-500",
  },
  WARNING: {
    icon: TriangleAlert,
    box: "border-amber-300/80 bg-amber-50",
    chip: "text-amber-800 ring-amber-200",
    ring: "ring-amber-200",
    mark: "text-amber-600",
    text: "text-amber-950",
    muted: "text-amber-900/70",
    dot: "bg-amber-500",
  },
  DANGER: {
    icon: OctagonAlert,
    box: "border-red-300/80 bg-red-50",
    chip: "text-red-800 ring-red-200",
    ring: "ring-red-200",
    mark: "text-red-600",
    text: "text-red-950",
    muted: "text-red-900/70",
    dot: "bg-red-500",
  },
};
