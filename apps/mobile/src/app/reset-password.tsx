import { passwordSchema } from "@repo/validation";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AppText, Button, Notice, Screen, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";

/** Opened from the reset email (a universal link to /reset-password?token=…). */
export default function ResetPasswordScreen() {
  const { spacing } = useAppTheme();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; description: string } | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (!token) return;
    const parsed = passwordSchema.safeParse(password);
    const next = {
      password: parsed.success ? undefined : parsed.error.issues[0]?.message,
      confirm: confirm === password ? undefined : "Passwords don't match",
    };
    setErrors(next);
    if (!parsed.success || next.confirm) return;
    setBusy(true);
    setFailure(null);
    try {
      await api.auth.resetPassword(token, parsed.data);
      setDone(true);
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "New password" }} />
      <Screen>
        {!token ? (
          <>
            <Notice
              tone="danger"
              title="This link is incomplete"
              description="Open the latest reset email again, or ask for a new link."
            />
            <Button label="Request a new link" onPress={() => router.replace("/forgot-password")} />
          </>
        ) : done ? (
          <>
            <Notice
              tone="success"
              title="Password changed"
              description="Sign in with your new password. You were signed out on every device."
              testID="reset-done"
            />
            <Button
              label="Sign in"
              size="lg"
              fullWidth
              onPress={() => router.replace("/sign-in")}
            />
          </>
        ) : (
          <>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="title">Choose a new password</AppText>
              <AppText tone="muted">Use at least 10 characters.</AppText>
            </View>
            <TextField
              label="New password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              error={errors.password}
              testID="reset-password"
            />
            <TextField
              label="Confirm new password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              error={errors.confirm}
              testID="reset-confirm"
            />
            {failure ? (
              <Notice tone="danger" title={failure.title} description={failure.description} />
            ) : null}
            <Button
              label="Save password"
              size="lg"
              fullWidth
              loading={busy}
              onPress={submit}
              testID="reset-submit"
            />
          </>
        )}
      </Screen>
    </>
  );
}
