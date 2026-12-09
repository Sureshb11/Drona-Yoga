import { PageSkeleton } from "@/components/common/page-skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <PageSkeleton />
    </div>
  );
}
