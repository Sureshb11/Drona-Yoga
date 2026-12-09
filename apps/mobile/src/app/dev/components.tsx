import { Redirect, Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  StatusBadge,
  TextField,
} from "@/components/ui";
import { useAppTheme } from "@/lib/theme";

/** Development-only catalogue of the shared UI kit. Production builds redirect home. */
export default function ComponentGallery() {
  const { spacing } = useAppTheme();
  const [email, setEmail] = useState("");
  if (!__DEV__) return <Redirect href="/" />;
  const emailError = email && !email.includes("@") ? "Enter a valid email address" : undefined;

  return (
    <>
      <Stack.Screen options={{ title: "Components" }} />
      <Screen>
        <Card>
          <AppText variant="eyebrow" tone="brand">
            Typography
          </AppText>
          <AppText variant="display">Display</AppText>
          <AppText variant="title">Title</AppText>
          <AppText variant="heading">Heading</AppText>
          <AppText>Body text for longer descriptions.</AppText>
          <AppText variant="caption" tone="muted">
            Caption in muted tone
          </AppText>
        </Card>
        <Card>
          <AppText variant="heading">Buttons</AppText>
          <Button label="Primary" />
          <Button label="Secondary" variant="secondary" />
          <Button label="Outline" variant="outline" />
          <Button label="Ghost" variant="ghost" />
          <Button label="Destructive" variant="destructive" />
          <Button label="Loading" loading />
          <Button label="Disabled" disabled />
        </Card>
        <Card>
          <AppText variant="heading">Form field</AppText>
          <TextField
            label="Email"
            hint="We'll never share it."
            value={email}
            onChangeText={setEmail}
            error={emailError}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </Card>
        <Card>
          <AppText variant="heading">Status badges</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {["active", "grace", "pending_payment", "expired", "scheduled", "live", "refunded"].map(
              (s) => (
                <StatusBadge key={s} status={s} />
              ),
            )}
          </View>
        </Card>
        <Card>
          <LoadingState label="Loading classes" />
          <EmptyState title="No classes yet" description="Classes from your batches appear here." />
          <ErrorState description="We couldn't load this." onRetry={() => undefined} />
        </Card>
      </Screen>
    </>
  );
}
