import { Redirect, Stack } from "expo-router";
import { useAuth, useSession } from "@/features/auth/auth-provider";
import { usePushNotifications } from "@/features/notifications/use-push-notifications";
import { useOnForeground } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { useAppTheme } from "@/lib/theme";

/** Signed-in side effects: push registration, notification taps, session checks on resume. */
function SignedInEffects() {
  const { user } = useSession();
  usePushNotifications(user.id);
  // Coming back to the app re-checks the session; a 401 returns to sign-in (see lib/api.ts).
  useOnForeground(() => void api.auth.session().catch(() => undefined));
  return null;
}

/** Everything signed-in lives here: without a session the app returns to sign-in. */
export default function SignedInLayout() {
  const { colors } = useAppTheme();
  const { state } = useAuth();
  // The native splash stays up while the session is checked (see app/_layout.tsx).
  if (state.status === "loading") return null;
  if (state.status === "signedOut") return <Redirect href="/sign-in" />;
  return (
    <>
      <SignedInEffects />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700" },
          contentStyle: { backgroundColor: colors.background },
          headerBackButtonDisplayMode: "minimal",
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="classes/[classId]" options={{ title: "Class" }} />
        <Stack.Screen name="groups/[batchId]/index" options={{ title: "" }} />
        <Stack.Screen name="groups/[batchId]/info" options={{ title: "Group info" }} />
        <Stack.Screen name="batches/index" options={{ title: "My batches" }} />
        <Stack.Screen name="batches/[batchId]" options={{ title: "Batch" }} />
        <Stack.Screen name="membership/index" options={{ title: "Membership" }} />
        <Stack.Screen name="membership/[paymentId]" options={{ title: "Payment" }} />
        <Stack.Screen name="membership/plans" options={{ title: "Plans and add-ons" }} />
        <Stack.Screen name="attendance" options={{ title: "Attendance" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="profile-edit" options={{ title: "Edit profile" }} />
        <Stack.Screen name="manage/people/index" options={{ title: "People" }} />
        <Stack.Screen name="manage/people/[userId]" options={{ title: "" }} />
        <Stack.Screen name="manage/people/invite" options={{ title: "Invite a teacher" }} />
        <Stack.Screen name="manage/batches/index" options={{ title: "Batches" }} />
        <Stack.Screen name="manage/batches/new" options={{ title: "New batch" }} />
        <Stack.Screen name="manage/batches/[batchId]/index" options={{ title: "" }} />
        <Stack.Screen name="manage/batches/[batchId]/edit" options={{ title: "Batch details" }} />
        <Stack.Screen name="manage/batches/[batchId]/teachers" options={{ title: "Teachers" }} />
        <Stack.Screen
          name="manage/batches/[batchId]/add-student"
          options={{ title: "Add a student" }}
        />
        <Stack.Screen
          name="manage/batches/[batchId]/schedule"
          options={{ title: "Add to schedule" }}
        />
        <Stack.Screen
          name="manage/classes/[classId]/attendance"
          options={{ title: "Attendance" }}
        />
        <Stack.Screen name="manage/memberships/index" options={{ title: "Memberships" }} />
        <Stack.Screen name="manage/memberships/grant" options={{ title: "Give a membership" }} />
        <Stack.Screen name="manage/catalog/index" options={{ title: "Plans and add-ons" }} />
        <Stack.Screen name="manage/catalog/plan" options={{ title: "Plan" }} />
        <Stack.Screen name="manage/catalog/addon" options={{ title: "Add-on" }} />
        <Stack.Screen name="manage/payments/index" options={{ title: "Payments" }} />
        <Stack.Screen name="manage/payments/[paymentId]" options={{ title: "Payment" }} />
        <Stack.Screen name="manage/reports" options={{ title: "Reports" }} />
        <Stack.Screen name="manage/audit" options={{ title: "Audit log" }} />
      </Stack>
    </>
  );
}
