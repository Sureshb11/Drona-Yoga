import type { ReactNode } from "react";
import type { AppArea } from "@/lib/navigation";
import { requireArea } from "@/server/session";
import { SessionUserProvider } from "./session-user";

/** Renders a role workspace only for a signed-in user with that role. Use inside <Suspense>. */
export async function AreaGate({ area, children }: { area: AppArea; children: ReactNode }) {
  const actor = await requireArea(area);
  return (
    <SessionUserProvider user={{ name: actor.name, email: actor.email, role: actor.role }}>
      {children}
    </SessionUserProvider>
  );
}
