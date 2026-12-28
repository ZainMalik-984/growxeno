import { Bone, SkeletonCard, SkeletonPage } from "@/components/ui/skeleton";
import { TabSkeleton } from "./tab-skeleton";

/**
 * Shaped like an outsourced worker's page: the profile header with its tabs,
 * then the open tab.
 */
export default function OutsourcedWorkerLoading() {
  return (
    <SkeletonPage label="Loading outsourced worker">
      <div className="@container">
        <div className="space-y-4 md:space-y-6">
          <SkeletonCard className="max-sm:-mt-5 max-md:border-t-0 sm:max-md:-mt-8">
            <div className="flex items-center gap-4 px-5 py-5 sm:gap-5 sm:px-6 sm:py-6">
              <Bone className="size-14 shrink-0 rounded-[14px] sm:size-16" />
              <div className="space-y-2">
                <Bone className="h-7 w-44 rounded-[8px]" />
                <Bone className="h-3 w-56 max-w-full" soft />
              </div>
            </div>
            <div className="flex gap-6 border-t border-zinc-100 px-5 py-3.5 sm:px-6">
              <Bone className="h-3 w-16" />
              {[0, 1, 2].map((i) => (
                <Bone key={i} className="h-3 w-14" soft />
              ))}
            </div>
          </SkeletonCard>

          <TabSkeleton />
        </div>
      </div>
    </SkeletonPage>
  );
}
