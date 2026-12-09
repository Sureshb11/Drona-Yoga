import type { AdminUser } from "@repo/contracts";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AppText, Button, Card, Notice, Screen, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Invites a teacher by email. The server creates the account and emails a link to choose a
 * password (valid 7 days); nothing here sets or sees a password.
 */
export function InviteForm() {
  const { spacing } = useAppTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invited, setInvited] = useState<AdminUser | null>(null);
  const emailOk = EMAIL.test(email.trim());
  const ready = name.trim().length >= 2 && emailOk;

  async function invite() {
    setBusy(true);
    setError(null);
    try {
      const user = await api.admin.inviteUser({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role: "instructor",
      });
      haptics.success();
      setInvited(user);
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  if (invited)
    return (
      <Screen>
        <Notice
          tone="success"
          title={`Invite sent to ${invited.email}`}
          description={`${invited.name} chooses a password from the email (the link works for 7 days), then signs in to the app as a teacher.`}
          testID="invite-sent"
        />
        <View style={{ gap: spacing.sm }}>
          <Button
            label="Add them to a batch"
            onPress={() => router.replace("/manage/batches")}
            fullWidth
          />
          <Button
            label="Invite another teacher"
            variant="outline"
            fullWidth
            onPress={() => {
              setInvited(null);
              setName("");
              setEmail("");
            }}
          />
        </View>
      </Screen>
    );

  return (
    <Screen>
      <AppText tone="muted">
        They get an email with a link to choose a password. Students sign up on their own.
      </AppText>
      <Card>
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          autoComplete="name"
          maxLength={80}
          testID="invite-name"
        />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          error={email.trim() && !emailOk ? "Check the email address" : undefined}
          testID="invite-email"
        />
      </Card>
      {error ? <Notice tone="danger" title={error} testID="invite-error" /> : null}
      <Button
        label="Send invite"
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void invite()}
        testID="invite-send"
      />
    </Screen>
  );
}
