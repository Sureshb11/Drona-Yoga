import * as Haptics from "expo-haptics";

/**
 * Light touch feedback, the way native apps confirm a tap. Haptics are a nicety: devices
 * without a motor (or with feedback turned off) simply do nothing, so failures are ignored.
 */
function run(effect: () => Promise<void>) {
  effect().catch(() => undefined);
}

export const haptics = {
  /** A button or tab press. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Moving between options (tabs, toggles). */
  select: () => run(() => Haptics.selectionAsync()),
  /** Something finished well (signed in, joined, saved). */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something needs attention (form errors, failures). */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
