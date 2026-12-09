import { Skeleton } from "@/components/ui/skeleton";

export function ClassroomLoading() {
  return (
    <div
      className="flex h-dvh flex-col gap-4 bg-foreground p-4"
      aria-busy="true"
      aria-label="Loading classroom"
    >
      <Skeleton className="h-10 w-64 bg-background/10" />
      <Skeleton className="flex-1 bg-background/10" />
      <Skeleton className="mx-auto h-10 w-80 bg-background/10" />
    </div>
  );
}
