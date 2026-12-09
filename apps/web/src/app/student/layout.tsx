import { Suspense } from "react";
import { AreaGate } from "@/components/auth/area-gate";
import { AreaLoading } from "@/components/auth/area-loading";

// The gate redirects or 404s without a matching session, so Next.js can't render this segment or
// the pages below it to validate instant navigation. Every page under it also exports
// `instant = false`; navigations into a role workspace wait on the session check.
export const instant = false;

/** /student/*: signed-in student accounts only. */
export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return (
    <Suspense fallback={<AreaLoading />}>
      <AreaGate area="student">{children}</AreaGate>
    </Suspense>
  );
}
