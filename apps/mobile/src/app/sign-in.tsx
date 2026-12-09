import { ApiError } from "@repo/api-client";
import { Redirect, Stack, router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Notice, Screen, TextField } from "@/components/ui";
import { AuthFooterLink, AuthHeader } from "@/features/auth/auth-header";
import { ResendVerification } from "@/features/auth/resend-verification";
import { useAuth } from "@/features/auth/auth-provider";
import { describeError } from "@/lib/errors";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";

export default function SignInScreen() {
  const { spacing } = useAppTheme();
  const { state, signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; description: string } | null>(null);
  const [unverified, setUnverified] = useState(false);

  if (state.status === "signedIn") return <Redirect href="/home" />;

  async function submit() {
    if (!email.trim() || !password) {
      haptics.warning();
      setError({ title: "Check your details", description: "Enter your email and password." });
      return;
    }
    setBusy(true);
    setError(null);
    setUnverified(false);
    try {
      await signIn(email.trim(), password);
      haptics.success();
    } catch (e) {
      haptics.warning();
      const described = describeError(e);
      setUnverified(e instanceof ApiError && e.code === "EMAIL_NOT_VERIFIED");
      // A wrong password comes back as UNAUTHENTICATED; say so plainly.
      setError(
        described.title === "Please sign in"
          ? { title: "Couldn't sign in", description: "Check your email and password." }
          : described,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "" }} />
      <Screen>
        <AuthHeader
          art
          title="Welcome back"
          subtitle="Sign in to join your classes and batch groups."
        />
        <TextField
          label="Email"
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          testID="sign-in-email"
        />
        <View style={{ gap: spacing.xs }}>
          <TextField
            label="Password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            testID="sign-in-password"
          />
          <View style={{ alignSelf: "flex-end" }}>
            <Button
              label="Forgot password?"
              variant="ghost"
              size="sm"
              onPress={() => router.push("/forgot-password")}
              testID="sign-in-forgot"
            />
          </View>
        </View>
        {error ? (
          <Notice
            tone="danger"
            title={error.title}
            description={error.description}
            testID="sign-in-error"
          />
        ) : null}
        {unverified ? <ResendVerification email={email.trim()} /> : null}
        <Button
          label="Sign in"
          size="lg"
          fullWidth
          loading={busy}
          onPress={submit}
          testID="sign-in-submit"
        />
        <AuthFooterLink
          text="New here?"
          link="Create an account"
          onPress={() => router.replace("/sign-up")}
          testID="sign-in-sign-up"
        />
      </Screen>
    </>
  );
}
