import { Skeleton } from "@/components/ui/skeleton";

/** Shown while the session is checked for a role workspace. */
export function AreaLoading() {
  return (
    <div
      role="status"
      aria-label="Checking your session"
      className="flex min-h-dvh flex-col gap-4 p-6 lg:p-10"
    >
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72" />
      <Skeleton className="h-40 w-full max-w-3xl" />
    </div>
  );
}
