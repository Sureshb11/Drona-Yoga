import type { AdminUser } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import {
  AppText,
  Avatar,
  Button,
  Card,
  Chips,
  ErrorState,
  LoadingState,
  MultiSelectField,
  Notice,
  Screen,
  SearchField,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { useDebounced } from "@/lib/use-debounced";

/** Finds one student by name or email. */
function StudentPicker({
  student,
  onPick,
}: {
  student: AdminUser | null;
  onPick: (student: AdminUser | null) => void;
}) {
  const { colors, spacing, shape } = useAppTheme();
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim());
  const { data } = useApiQuery(
    useCallback(
      () =>
        search
          ? api.admin.listUsers({ role: "student", q: search, limit: 8 }).then((r) => r.data)
          : Promise.resolve([] as AdminUser[]),
      [search],
    ),
  );
  if (student)
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Avatar name={student.name} size={44} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{student.name}</AppText>
          <AppText variant="caption" tone="muted">
            {student.email}
          </AppText>
        </View>
        <Button label="Change" size="sm" variant="ghost" onPress={() => onPick(null)} />
      </View>
    );
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="label" style={{ fontSize: 14 }}>
        Student
      </AppText>
      <SearchField
        value={q}
        onChange={setQ}
        placeholder="Type a name or email"
        testID="grant-search"
      />
      {(data ?? []).map((s) => (
        <Pressable
          key={s.id}
          accessibilityRole="button"
          accessibilityLabel={`Choose ${s.name}`}
          onPress={() => onPick(s)}
          testID={`grant-student-${s.id}`}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            padding: spacing.sm,
            borderRadius: shape.control,
            backgroundColor: pressed ? colors.muted : "transparent",
          })}
        >
          <Avatar name={s.name} size={32} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" numberOfLines={1}>
              {s.name}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {s.email}
            </AppText>
          </View>
        </Pressable>
      ))}
      {search && data && data.length === 0 ? (
        <AppText tone="muted">No student matches. Students create their own account first.</AppText>
      ) : null}
    </View>
  );
}

/**
 * A complimentary plan (and add-ons) for a student who paid outside the app (D-57). No money
 * moves; the server records it with the reason in the audit log.
 */
export function GrantForm() {
  const load = useCallback(async () => {
    const [plans, addons] = await Promise.all([
      api.adminBilling.plans(),
      api.adminBilling.addons(),
    ]);
    return { plans: plans.filter((p) => p.active), addons: addons.filter((a) => a.active) };
  }, []);
  const { data, error, reload } = useApiQuery(load);
  const [student, setStudent] = useState<AdminUser | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [months, setMonths] = useState<number | null>(null);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [reason, setReason] = useState("Paid directly");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading plans" />;

  const plan = data.plans.find((p) => p.id === planId);
  const ready = !!student && !!plan && reason.trim().length >= 3;

  async function grant() {
    if (!student || !plan) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.adminBilling.grant({
        studentId: student.id,
        planId: plan.id,
        months: months ?? undefined,
        addonIds,
        reason: reason.trim(),
      });
      setMessage({ tone: "success", text: `${student.name} now has ${plan.name}.` });
      setTimeout(() => router.back(), 900);
    } catch (e) {
      setMessage({ tone: "danger", text: describeError(e).description });
    } finally {
      setBusy(false);
    }
  }

  if (data.plans.length === 0)
    return (
      <Screen>
        <Notice tone="info" title="Create a plan first, then you can give it to students." />
        <Button label="Plans and add-ons" onPress={() => router.replace("/manage/catalog")} />
      </Screen>
    );

  return (
    <Screen>
      <Card>
        <StudentPicker student={student} onPick={setStudent} />
      </Card>
      <Card>
        <SelectField
          label="Plan"
          value={planId}
          options={data.plans.map((p) => ({
            value: p.id,
            label: p.name,
            description: `${p.durationMonths} month${p.durationMonths === 1 ? "" : "s"} · ${formatMoney(p.pricePaise)}`,
          }))}
          onChange={(id) => {
            setPlanId(id);
            setMonths(null);
          }}
          placeholder="Choose a plan"
          testID="grant-plan"
        />
        {plan ? (
          <Chips
            label="Length"
            options={[...new Set([plan.durationMonths, 1, 3, 6, 12])]
              .sort((a, b) => a - b)
              .map((m) => ({ value: m, label: `${m} month${m === 1 ? "" : "s"}` }))}
            value={months ?? plan.durationMonths}
            onChange={(v) => setMonths(v as number)}
            testID="grant-months"
          />
        ) : null}
        {data.addons.length ? (
          <MultiSelectField
            label="Add-ons"
            values={addonIds}
            options={data.addons.map((a) => ({ value: a.id, label: a.name }))}
            onChange={setAddonIds}
            hint="They end with the plan"
          />
        ) : null}
        <TextField
          label="Reason"
          value={reason}
          onChangeText={setReason}
          hint="Kept in the audit log, for example: Paid by UPI on 9 Dec"
          testID="grant-reason"
        />
      </Card>
      {message ? <Notice tone={message.tone} title={message.text} testID="grant-message" /> : null}
      <Button
        label="Give membership"
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void grant()}
        testID="grant-save"
      />
    </Screen>
  );
}
