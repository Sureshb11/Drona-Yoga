import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Button, LoadingState, Notice, Screen } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";

type State =
  | { kind: "verifying" }
  | { kind: "done"; message: string }
  | { kind: "failed"; title: string; description: string };

/** Opened from the verification email (a universal link to /verify-email?token=…). */
export default function VerifyEmailScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { state: auth } = useAuth();
  const [state, setState] = useState<State>(
    token
      ? { kind: "verifying" }
      : {
          kind: "failed",
          title: "This link is incomplete",
          description: "Open the latest verification email again.",
        },
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api.auth.verifyEmail(token).then(
      (ack) => !cancelled && setState({ kind: "done", message: ack.message }),
      (e: unknown) => {
        if (cancelled) return;
        const d = describeError(e);
        setState({ kind: "failed", title: d.title, description: d.description });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  const next = auth.status === "signedIn" ? "/home" : "/sign-in";
  return (
    <>
      <Stack.Screen options={{ title: "Verify email" }} />
      {state.kind === "verifying" ? (
        <LoadingState label="Verifying your email" />
      ) : (
        <Screen>
          {state.kind === "done" ? (
            <Notice
              tone="success"
              title="Email verified"
              description={state.message}
              testID="verify-done"
            />
          ) : (
            <Notice
              tone="danger"
              title={state.title}
              description={state.description}
              testID="verify-failed"
            />
          )}
          <Button
            label={auth.status === "signedIn" ? "Continue" : "Sign in"}
            size="lg"
            fullWidth
            onPress={() => router.replace(next)}
          />
        </Screen>
      )}
    </>
  );
}
