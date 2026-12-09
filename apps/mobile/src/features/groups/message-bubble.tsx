import Ionicons from "@expo/vector-icons/Ionicons";
import type { GroupMessage } from "@repo/contracts";
import { Image, Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBytes, formatTime } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";

const ROLE_LABEL = { admin: "Admin", instructor: "Teacher", student: null } as const;

/** One chat message: author, time, reply quote, photos, documents and text. */
export function MessageBubble({
  message: m,
  authHeaders,
  onLongPress,
  onOpenDocument,
}: {
  message: GroupMessage;
  /** The bearer header, so private images load through the authorised route. */
  authHeaders: Record<string, string>;
  onLongPress?: () => void;
  onOpenDocument: (attachment: GroupMessage["attachments"][number]) => void;
}) {
  const { colors, spacing, radius, shape } = useAppTheme();
  const badge = ROLE_LABEL[m.author.role];
  const fg = m.mine ? colors.primaryForeground : colors.foreground;
  const images = m.attachments.filter((a) => a.kind === "image");
  const documents = m.attachments.filter((a) => a.kind === "document");

  return (
    <View style={{ alignItems: m.mine ? "flex-end" : "flex-start", gap: 4, paddingVertical: 4 }}>
      {m.mine ? null : (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", marginLeft: 4 }}>
          <AppText variant="caption" style={{ fontWeight: "700" }}>
            {m.author.name}
          </AppText>
          {badge ? (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 6,
                backgroundColor: colors.accent,
              }}
            >
              <AppText
                variant="caption"
                style={{ color: colors.accentForeground, fontWeight: "700", fontSize: 11 }}
              >
                {badge}
              </AppText>
            </View>
          ) : null}
          <AppText variant="caption" tone="muted">
            {formatTime(m.createdAt)}
          </AppText>
        </View>
      )}
      {m.deleted ? (
        <View
          style={{
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: colors.border,
            borderRadius: radius * 2,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          {/* No italic: the brand font has no italic face, and Android clips the synthetic one. */}
          <AppText variant="caption" tone="muted">
            {m.deletedByModerator ? "Removed by a moderator" : "This message was deleted"}
          </AppText>
        </View>
      ) : (
        <Pressable
          onLongPress={onLongPress}
          accessibilityHint={onLongPress ? "Long press for reply and delete" : undefined}
          testID={`message-${m.id}`}
          style={{
            maxWidth: "82%",
            gap: spacing.sm,
            backgroundColor: m.mine ? colors.primary : colors.card,
            borderWidth: m.mine ? 0 : 1,
            borderColor: colors.border,
            borderRadius: shape.card,
            borderBottomRightRadius: m.mine ? 6 : shape.card,
            borderBottomLeftRadius: m.mine ? shape.card : 6,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          {m.replyTo ? (
            <View
              style={{
                borderLeftWidth: 3,
                borderLeftColor: m.mine ? colors.primaryForeground : colors.primary,
                paddingLeft: spacing.sm,
                opacity: 0.85,
              }}
            >
              <AppText variant="caption" style={{ color: fg, fontWeight: "600" }}>
                {m.replyTo.authorName}
              </AppText>
              <AppText variant="caption" numberOfLines={2} style={{ color: fg }}>
                {m.replyTo.preview ?? "Deleted message"}
              </AppText>
            </View>
          ) : null}
          {images.map((a) => (
            <Image
              key={a.id}
              source={{ uri: api.resolveUrl(a.url), headers: authHeaders }}
              accessibilityLabel={a.fileName}
              resizeMode="cover"
              style={{ width: 220, height: 160, borderRadius: radius }}
            />
          ))}
          {documents.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => onOpenDocument(a)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${a.fileName}`}
              style={{
                backgroundColor: colors.card,
                borderRadius: radius,
                padding: spacing.sm,
                gap: 2,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="document-text-outline" size={16} color={colors.primaryStrong} />
                <AppText variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {a.fileName}
                </AppText>
              </View>
              <AppText variant="caption" tone="muted">
                {formatBytes(a.sizeBytes)} · Tap to open
              </AppText>
            </Pressable>
          ))}
          {m.body ? <AppText style={{ color: fg }}>{m.body}</AppText> : null}
        </Pressable>
      )}
      {m.mine ? (
        <AppText variant="caption" tone="muted" style={{ marginRight: 6 }}>
          {formatTime(m.createdAt)}
        </AppText>
      ) : null}
    </View>
  );
}
