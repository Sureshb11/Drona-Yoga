import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, Redirect, router } from "expo-router";
import { useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Sheet } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { BrandMark } from "@/features/brand/brand-mark";
import { WelcomeArt } from "@/features/brand/welcome-art";
import { ApiHealthCard } from "@/features/system/api-health-card";
import { brand, useAppTheme } from "@/lib/theme";

const CHIPS = ["Live video", "Small batches", "Batch chat"];

/** Signed-out start: the brand art, a promise in one line, and the two ways in, pinned at the bottom. */
export default function WelcomeScreen() {
  const { colors, spacing, shape } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { state } = useAuth();
  const [help, setHelp] = useState(false);
  // The native splash stays up while the session is checked (see app/_layout.tsx).
  if (state.status === "loading") return null;
  if (state.status === "signedIn") return <Redirect href="/home" />;
  const art = Math.min(width - spacing.xl * 2, 320);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + spacing.lg,
          paddingHorizontal: spacing.xl,
          gap: spacing.lg,
        }}
        bounces={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <BrandMark size={34} />
          <AppText variant="heading">{brand.name}</AppText>
        </View>

        <WelcomeArt size={art} />

        <View style={{ gap: spacing.sm }}>
          <AppText variant="display">Breathe with your batch, live.</AppText>
          <AppText tone="muted" style={{ fontSize: 16, lineHeight: 24 }}>
            {brand.tagline ??
              "Small live classes with your teacher, from your living room. Your group and your progress in one calm place."}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 4 }}>
            {CHIPS.map((chip) => (
              <View
                key={chip}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: 6,
                  borderRadius: shape.pill,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <AppText variant="caption" style={{ fontWeight: "600" }}>
                  {chip}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <View
        style={{
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.md,
          paddingBottom: insets.bottom + spacing.md,
          gap: spacing.xs,
        }}
      >
        <Button
          label="Get started"
          variant="contrast"
          size="lg"
          fullWidth
          icon={<Ionicons name="arrow-forward" size={20} color={colors.background} />}
          onPress={() => router.push("/sign-up")}
          testID="welcome-sign-up"
        />
        <View
          style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 2 }}
        >
          <AppText tone="muted">Already a member?</AppText>
          <Button
            label="Sign in"
            variant="ghost"
            size="sm"
            onPress={() => router.push("/sign-in")}
            testID="welcome-sign-in"
          />
        </View>
        <Button
          label="Trouble connecting?"
          variant="ghost"
          size="sm"
          onPress={() => setHelp(true)}
          testID="welcome-help"
        />
      </View>

      <Sheet
        visible={help}
        onClose={() => setHelp(false)}
        title="Trouble connecting?"
        description={
          brand.supportEmail
            ? `Check this phone can reach ${brand.name}. Still stuck? Write to ${brand.supportEmail}.`
            : `Check this phone can reach ${brand.name}.`
        }
      >
        <ApiHealthCard />
        {__DEV__ ? (
          <Link
            href="/dev/components"
            onPress={() => setHelp(false)}
            style={{ alignSelf: "center", padding: spacing.sm }}
          >
            <AppText variant="label" tone="brand">
              Component gallery (development only)
            </AppText>
          </Link>
        ) : null}
      </Sheet>
    </View>
  );
}
