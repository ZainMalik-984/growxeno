import { Clock, Eye, type LucideIcon, MessageCircle, MonitorPlay, Sparkles, ThumbsUp, UserPlus, Users } from "lucide-react";

import { CategoryThumb } from "@/components/catalog/category-thumb";
import type { ServiceMetricType } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";

/** The pictures beside the order filters' choices (owner request, 2027-01-02). */

const SERVICE_ICONS: Record<ServiceMetricType | "NONE", [LucideIcon, string]> = {
  VIEWS: [Eye, "bg-sky-100 text-sky-700"],
  CHANNEL_VIEWS: [MonitorPlay, "bg-blue-100 text-blue-700"],
  SUBSCRIBERS: [UserPlus, "bg-rose-100 text-rose-700"],
  WATCH_HOURS: [Clock, "bg-amber-100 text-amber-700"],
  FOLLOWERS: [Users, "bg-violet-100 text-violet-700"],
  LIKES: [ThumbsUp, "bg-emerald-100 text-emerald-700"],
  COMMENTS: [MessageCircle, "bg-teal-100 text-teal-700"],
  NONE: [Sparkles, "bg-zinc-100 text-zinc-600"],
};

/** What the service counts, with its category's logo on the corner. */
export function ServiceIcon({ metric, category, imageUrl }: { metric: ServiceMetricType | null | undefined; category: string; imageUrl: string | null }) {
  const [Icon, tone] = SERVICE_ICONS[metric ?? "NONE"];
  return (
    <span className="relative inline-grid">
      <span className={cn("grid size-9 place-items-center rounded-[10px]", tone)}>
        <Icon className="size-[18px]" />
      </span>
      <CategoryThumb name={category} imageUrl={imageUrl} size={16} className="absolute -bottom-1 -right-1.5 rounded-full bg-white ring-2 ring-white" />
    </span>
  );
}

const AVATAR_TONES = ["bg-indigo-600", "bg-emerald-600", "bg-rose-600", "bg-amber-600", "bg-sky-600", "bg-violet-600", "bg-teal-600"];

/** Initials on a colour that stays the same for the same name. */
export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = ((words[0]?.[0] ?? "?") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : "")).toUpperCase();
  const tone = AVATAR_TONES[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % AVATAR_TONES.length];
  return <span className={cn("grid size-8 place-items-center rounded-full text-[11px] font-bold text-white", tone)}>{initials}</span>;
}

/** The "anyone" choice of a person or account filter. */
export function AnyIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-8 place-items-center rounded-full border border-dashed border-zinc-300 bg-zinc-50 text-zinc-500">
      <Icon className="size-4" />
    </span>
  );
}
