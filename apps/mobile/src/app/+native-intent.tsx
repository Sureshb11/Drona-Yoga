import { resolveIncomingLink } from "@/lib/links";

/**
 * Rewrites links that open the app (universal links, app links, the custom scheme) to app
 * routes. The web app's /student/* URLs map to the matching screens; unknown links open Home.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // The development client launches the app with its own URL; leave it for expo-dev-client.
  if (__DEV__ && path.includes("expo-development-client")) return path;
  try {
    return resolveIncomingLink(path);
  } catch {
    return "/home";
  }
}
