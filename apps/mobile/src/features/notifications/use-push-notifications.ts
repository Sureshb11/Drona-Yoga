import { uuidSchema } from "@repo/validation";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { notificationRoute } from "@/lib/links";
import { registerForPush } from "./push";

// Taps already handled in this app run (the last response survives remounts).
const handled = new Set<string>();

/**
 * Registers this device for push while signed in, and opens the screen a tapped notification
 * points to (also when the tap launched the app). The path comes from the server and is checked
 * against the app's known routes before navigating.
 */
export function usePushNotifications(userId: string) {
  useEffect(() => {
    registerForPush().catch(() => undefined);
  }, [userId]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const key = response.notification.request.identifier;
    if (handled.has(key)) return;
    handled.add(key);
    const data = response.notification.request.content.data as Record<string, unknown> | undefined;
    const notificationId = uuidSchema.safeParse(data?.notificationId);
    if (notificationId.success)
      api.notifications.markRead({ ids: [notificationId.data] }).catch(() => undefined);
    const route = notificationRoute(data?.path);
    // Typed routes can't express a runtime-checked path; notificationRoute only allows known ones.
    if (route) router.push(route as never);
  }, [response]);
}
