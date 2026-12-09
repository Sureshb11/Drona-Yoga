import { useChat } from "@livekit/react-native";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText, Button } from "@/components/ui";
import { formatTime } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";

/**
 * Class chat over LiveKit's chat topic, the same one the web classroom uses, so web and phone
 * students talk to each other. LiveKit only lets participants with chat permission send.
 */
export function ChatSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors, radius, spacing } = useAppTheme();
  const { chatMessages, send, isSending } = useChat();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const message = text.trim();
    if (!message) return;
    setError(null);
    try {
      await send(message);
      setText("");
    } catch {
      setError("Your message didn't send. Try again.");
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.background }}
        edges={["top", "bottom", "left", "right"]}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={{ flexDirection: "row", alignItems: "center", padding: spacing.lg }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              Class chat
            </AppText>
            <Button label="Done" variant="ghost" size="sm" onPress={onClose} />
          </View>
          <FlatList
            data={[...chatMessages].reverse()}
            inverted
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
            ListEmptyComponent={<AppText tone="muted">No messages yet.</AppText>}
            renderItem={({ item: m }) => (
              <View style={{ gap: 2 }}>
                <AppText variant="caption" tone="muted">
                  {m.from?.name || "Someone"}
                  {m.from?.attributes.role === "host" ? " · Instructor" : ""} ·{" "}
                  {formatTime(new Date(m.timestamp).toISOString())}
                </AppText>
                <AppText>{m.message}</AppText>
              </View>
            )}
          />
          {error ? (
            <AppText tone="danger" style={{ paddingHorizontal: spacing.lg }}>
              {error}
            </AppText>
          ) : null}
          <View
            style={{
              flexDirection: "row",
              gap: spacing.sm,
              padding: spacing.lg,
              alignItems: "flex-end",
            }}
          >
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Message the class"
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel="Message the class"
              maxLength={500}
              multiline
              style={{
                flex: 1,
                minHeight: 44,
                maxHeight: 120,
                borderWidth: 1,
                borderColor: colors.input,
                borderRadius: radius,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                color: colors.foreground,
              }}
              testID="class-chat-input"
            />
            <Button
              label="Send"
              size="sm"
              loading={isSending}
              onPress={() => void submit()}
              testID="class-chat-send"
            />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
