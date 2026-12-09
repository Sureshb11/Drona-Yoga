import { signUpRequestSchema } from "@repo/contracts";
import { Redirect, Stack, router } from "expo-router";
import { useState } from "react";
import { Button, Checkbox, Notice, Screen, TextField } from "@/components/ui";
import { AuthFooterLink, AuthHeader } from "@/features/auth/auth-header";
import { useAuth } from "@/features/auth/auth-provider";
import { fieldErrors } from "@/features/auth/form";
import { ResendVerification } from "@/features/auth/resend-verification";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { haptics } from "@/lib/haptics";

export default function SignUpScreen() {
  const { state } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{ title: string; description: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (state.status === "signedIn") return <Redirect href="/home" />;

  async function submit() {
    setFailure(null);
    const parsed = signUpRequestSchema.safeParse({ name, email, password, acceptTerms });
    const next = fieldErrors(parsed.error);
    if (password && confirm !== password) next.confirm = "Passwords don't match";
    setErrors(next);
    if (!parsed.success || next.confirm) {
      haptics.warning();
      return;
    }
    setBusy(true);
    try {
      await api.auth.signUp(parsed.data);
      setSentTo(parsed.data.email);
      haptics.success();
    } catch (e) {
      haptics.warning();
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        <Screen>
          <AuthHeader
            title="Check your email"
            subtitle={`We sent a link to ${sentTo}. Open it on this phone to confirm your account, then sign in.`}
          />
          <Notice
            tone="success"
            title="Verification email sent"
            description="It can take a minute. Check your spam folder if it doesn't arrive."
            testID="sign-up-sent"
          />
          <ResendVerification email={sentTo} />
          <Button
            label="Go to sign in"
            size="lg"
            fullWidth
            onPress={() => router.replace("/sign-in")}
          />
        </Screen>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "" }} />
      <Screen>
        <AuthHeader
          title="Start practising"
          subtitle="Create your account, then join your batch's live classes."
        />
        <TextField
          label="Full name"
          icon="person-outline"
          value={name}
          onChangeText={setName}
          autoComplete="name"
          textContentType="name"
          error={errors.name}
          testID="sign-up-name"
        />
        <TextField
          label="Email"
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          error={errors.email}
          testID="sign-up-email"
        />
        <TextField
          label="Password"
          icon="lock-closed-outline"
          hint="At least 10 characters"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          error={errors.password}
          testID="sign-up-password"
        />
        <TextField
          label="Confirm password"
          icon="lock-closed-outline"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          error={errors.confirm}
          testID="sign-up-confirm"
        />
        <Checkbox
          label="I agree to the terms of service and privacy policy"
          checked={acceptTerms}
          onChange={setAcceptTerms}
          error={errors.acceptTerms}
          testID="sign-up-terms"
        />
        {failure ? (
          <Notice tone="danger" title={failure.title} description={failure.description} />
        ) : null}
        <Button
          label="Create account"
          size="lg"
          fullWidth
          loading={busy}
          onPress={submit}
          testID="sign-up-submit"
        />
        <AuthFooterLink
          text="Already a member?"
          link="Sign in"
          onPress={() => router.replace("/sign-in")}
        />
      </Screen>
    </>
  );
}
