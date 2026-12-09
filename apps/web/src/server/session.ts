import "server-only";
import type { Actor } from "@repo/core";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AREA_FOR_ROLE } from "@/lib/auth-redirect";
import type { AppArea } from "@/lib/navigation";
import { getCore } from "./core";

/** The signed-in caller for this request, re-validated against the database. */
export async function getCurrentActor(): Promise<Actor | null> {
  // Read the request first: it marks the render as dynamic, so prerendering never builds the core.
  const requestHeaders = await headers();
  return getCore().authService.resolveActor(requestHeaders);
}

/**
 * Guards a role workspace. Signed out → login (returning here afterwards). Signed in with
 * another role or suspended → 404, so the page neither renders nor confirms what it contains.
 */
export async function requireArea(area: AppArea): Promise<Actor> {
  const actor = await getCurrentActor();
  if (!actor) redirect(`/login?next=${encodeURIComponent(`/${area}`)}`);
  if (actor.status === "suspended" || AREA_FOR_ROLE[actor.role] !== area) notFound();
  return actor;
}
