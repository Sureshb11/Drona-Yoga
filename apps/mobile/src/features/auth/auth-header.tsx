import { Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
import { BrandMark } from "@/features/brand/brand-mark";
import { WelcomeArt } from "@/features/brand/welcome-art";
import { useAppTheme } from "@/lib/theme";

/**
 * The top of every sign-in style screen: the brand mark (or, with `art`, the welcome
 * illustration), a large title and one line.
 */
export function AuthHeader({
  title,
  subtitle,
  art = false,
}: {
  title: string;
  subtitle?: string;
  art?: boolean;
}) {
  const { spacing } = useAppTheme();
  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
      {art ? <WelcomeArt size={180} /> : <BrandMark size={52} />}
      <AppText variant="display" style={{ marginTop: spacing.sm }}>
        {title}
      </AppText>
      {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
    </View>
  );
}

/** "New here? Create an account" style footer: muted text with one tappable link. */
export function AuthFooterLink({
  text,
  link,
  onPress,
  testID,
}: {
  text: string;
  link: string;
  onPress: () => void;
  testID?: string;
}) {
  const { spacing } = useAppTheme();
  return (
    <View style={{ flex: 1, justifyContent: "flex-end", paddingTop: spacing.lg }}>
      <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap" }}>
        <AppText tone="muted">{text} </AppText>
        <Pressable accessibilityRole="link" onPress={onPress} hitSlop={12} testID={testID}>
          <AppText variant="bodyStrong" tone="brand">
            {link}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}
