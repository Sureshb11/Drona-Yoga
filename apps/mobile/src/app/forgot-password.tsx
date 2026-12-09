import { emailSchema } from "@repo/validation";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AppText, Button, Notice, Screen, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";

export default function ForgotPasswordScreen() {
  const { spacing } = useAppTheme();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; title: string; description?: string } | null>(
    null,
  );

  async function submit() {
    const parsed = emailSchema.safeParse(email);
    setError(parsed.success ? undefined : (parsed.error.issues[0]?.message ?? "Enter your email"));
    if (!parsed.success) return;
    setBusy(true);
    try {
      // The answer is the same whether or not an account exists, so it reveals nothing.
      const ack = await api.auth.forgotPassword(parsed.data);
      setResult({ ok: true, title: ack.message });
    } catch (e) {
      const d = describeError(e);
      setResult({ ok: false, title: d.title, description: d.description });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "Reset password" }} />
      <Screen>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="title">Forgot your password?</AppText>
          <AppText tone="muted">
            Enter your email and we&apos;ll send a link to choose a new one.
          </AppText>
        </View>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          error={error}
          onSubmitEditing={submit}
          testID="forgot-email"
        />
        {result ? (
          <Notice
            tone={result.ok ? "success" : "danger"}
            title={result.title}
            description={result.description}
            testID="forgot-result"
          />
        ) : null}
        <Button
          label="Send reset link"
          size="lg"
          fullWidth
          loading={busy}
          onPress={submit}
          testID="forgot-submit"
        />
        <Button
          label="Back to sign in"
          variant="ghost"
          onPress={() => router.replace("/sign-in")}
        />
      </Screen>
    </>
  );
}
