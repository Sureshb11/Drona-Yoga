import { env } from "@/env";

/** Whether this build offers in-app purchase (see EXPO_PUBLIC_IN_APP_CHECKOUT in env.ts). */
export const checkoutEnabled = env.EXPO_PUBLIC_IN_APP_CHECKOUT === "on";
