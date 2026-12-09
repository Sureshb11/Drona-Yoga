import type { AdminUser } from "@repo/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import {
  AppText,
  Avatar,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SearchField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { useDebounced } from "@/lib/use-debounced";

/**
 * Finds a student by name or email and adds them to the batch. The server checks seats, the
 * batch's status and that the account is a student.
 */
export function AddStudent({ batchId }: { batchId: string }) {
  const { colors, spacing, shape } = useAppTheme();
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim());
  const load = useCallback(async () => {
    const [found, members] = await Promise.all([
      api.admin.listUsers({ role: "student", status: "active", q: search || undefined, limit: 30 }),
      api.batches.members(batchId),
    ]);
    return { students: found.data, inBatch: new Set(members.map((m) => m.userId)) };
  }, [batchId, search]);
  const { data, error, reload, setData } = useApiQuery(load);
  const [adding, setAdding] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  async function add(student: AdminUser) {
    setAdding(student.id);
    setMessage(null);
    try {
      await api.batches.enroll(batchId, student.id);
      haptics.success();
      setData((d) => (d ? { ...d, inBatch: new Set([...d.inBatch, student.id]) } : d));
      setMessage({ tone: "success", text: `${student.name} is in the batch.` });
    } catch (e) {
      setMessage({ tone: "danger", text: describeError(e).description });
    } finally {
      setAdding(null);
    }
  }

  return (
    <FlatList
      data={data?.students ?? []}
      keyExtractor={(s) => s.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
      ListHeaderComponent={
        <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="Student name or email"
            testID="add-student-search"
          />
          {message ? (
            <Notice tone={message.tone} title={message.text} testID="add-student-message" />
          ) : null}
        </View>
      }
      renderItem={({ item }) => {
        const inBatch = data?.inBatch.has(item.id) ?? false;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={inBatch ? `${item.name}, already in the batch` : `Add ${item.name}`}
            accessibilityState={{ disabled: inBatch }}
            disabled={inBatch || adding !== null}
            onPress={() => void add(item)}
            testID={`add-student-${item.id}`}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              padding: spacing.md,
              borderRadius: shape.card,
              backgroundColor: pressed ? colors.muted : colors.card,
              opacity: inBatch ? 0.6 : 1,
            })}
          >
            <Avatar name={item.name} size={40} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong" numberOfLines={1}>
                {item.name}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {item.email}
              </AppText>
            </View>
            {adding === item.id ? (
              <ActivityIndicator color={colors.primaryStrong} />
            ) : (
              <AppText
                variant="caption"
                tone={inBatch ? "muted" : "brand"}
                style={{ fontWeight: "700" }}
              >
                {inBatch ? "Added" : "Add"}
              </AppText>
            )}
          </Pressable>
        );
      }}
      ListEmptyComponent={
        error ? (
          <ErrorState title={error.title} description={error.description} onRetry={reload} />
        ) : !data ? (
          <LoadingState label="Finding students" />
        ) : (
          <EmptyState
            icon="search-outline"
            title="No student found"
            description="Students create their own account in the app first."
          />
        )
      }
    />
  );
}
