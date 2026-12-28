import { Bone, SkeletonCard, SkeletonList } from "@/components/ui/skeleton";

/** Stands in for a tab of a worker's page while its data loads. */
export function TabSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <SkeletonCard className="p-5 sm:p-6">
        <Bone className="mb-5 h-4 w-32" />
        <SkeletonList rows={4} />
      </SkeletonCard>
    </div>
  );
}
