import type { AdminUser, UserRole } from "@repo/contracts";
import { USER_ROLES } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import {
  ActionSheet,
  Button,
  AppText,
  Avatar,
  ErrorState,
  ListGroup,
  ListRow,
  LoadingState,
  Notice,
  ReasonSheet,
  Screen,
  StatusBadge,
} from "@/components/ui";
import { useSession } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDate, formatShortAgo } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { A_ROLE, ROLE_LABEL } from "../labels";

type Pending =
  { kind: "role"; role: UserRole } | { kind: "status"; status: "active" | "suspended" } | null;

/**
 * One account: who they are, and the audited changes an admin can make (role, suspension).
 * The server refuses what isn't allowed, such as removing the last admin.
 */
export function PersonDetail({ userId }: { userId: string }) {
  const { spacing } = useAppTheme();
  const { user: me } = useSession();
  const {
    data: user,
    error,
    reload,
    setData,
  } = useApiQuery(useCallback(() => api.admin.getUser(userId), [userId]));
  const [roleSheet, setRoleSheet] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [done, setDone] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  if (error && !user)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!user) return <LoadingState label="Loading" />;

  const self = user.id === me.id;
  const suspended = user.status === "suspended";

  async function apply(reason: string) {
    if (!pending) return;
    const body =
      pending.kind === "role" ? { role: pending.role, reason } : { status: pending.status, reason };
    const updated: AdminUser = await api.admin.updateUser(userId, body);
    setData(updated);
    setDone(
      pending.kind === "role"
        ? `${updated.name} is now ${A_ROLE[updated.role]}.`
        : updated.status === "suspended"
          ? `${updated.name} is suspended and signed out everywhere.`
          : `${updated.name} can sign in again.`,
    );
  }

  async function resend() {
    if (!user) return;
    setResending(true);
    setResendError(null);
    try {
      await api.admin.resendInvite(user.id);
      setDone(`A new invite is on its way to ${user.email}. The old link no longer works.`);
    } catch (e) {
      setResendError(describeError(e).description);
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen>
      <View style={{ alignItems: "center", gap: spacing.sm }}>
        <Avatar name={user.name} size={80} />
        <AppText variant="title" style={{ textAlign: "center" }}>
          {user.name}
        </AppText>
        <AppText tone="muted">{user.email}</AppText>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <StatusBadge status={user.status} />
        </View>
      </View>

      {done ? <Notice tone="success" title={done} testID="person-done" /> : null}
      {resendError ? <Notice tone="danger" title={resendError} /> : null}
      {user.invitePending ? (
        <View style={{ gap: spacing.sm }}>
          <Notice
            tone="info"
            title="Invited: they haven't chosen a password yet"
            description="The emailed link works for 7 days. Send a new one if it was lost or ran out."
          />
          <Button
            label="Send the invite again"
            variant="outline"
            loading={resending}
            onPress={() => void resend()}
            testID="person-resend"
          />
        </View>
      ) : null}

      <ListGroup title="Account">
        <ListRow icon="person-outline" label="Role" value={ROLE_LABEL[user.role]} />
        <ListRow
          icon="mail-outline"
          label="Email"
          value={user.emailVerified ? "Confirmed" : "Not confirmed"}
        />
        <ListRow icon="calendar-outline" label="Joined" value={formatDate(user.createdAt)} />
        <ListRow
          icon="time-outline"
          label="Last sign-in"
          value={user.lastActiveAt ? formatShortAgo(user.lastActiveAt) : "Never"}
        />
      </ListGroup>

      <ListGroup title="Changes (kept in the audit log)">
        <ListRow
          icon="swap-horizontal-outline"
          label="Change role"
          onPress={() => setRoleSheet(true)}
          testID="person-role"
        />
        {self ? null : (
          <ListRow
            icon={suspended ? "lock-open-outline" : "ban-outline"}
            label={suspended ? "Allow sign-in again" : "Suspend account"}
            destructive={!suspended}
            onPress={() =>
              setPending({ kind: "status", status: suspended ? "active" : "suspended" })
            }
            testID="person-status"
          />
        )}
        <ListRow
          icon="shield-checkmark-outline"
          label="History"
          onPress={() =>
            router.push({
              pathname: "/manage/audit",
              params: { entityType: "user", entityId: user.id },
            })
          }
        />
      </ListGroup>

      <ActionSheet
        visible={roleSheet}
        onClose={() => setRoleSheet(false)}
        title={`Change ${user.name}'s role`}
        description="Teachers can be added to batches and host classes. Admins run the whole studio."
        actions={USER_ROLES.filter((r) => r !== user.role).map((role) => ({
          label: `Make ${ROLE_LABEL[role].toLowerCase()}`,
          onPress: () => setPending({ kind: "role", role }),
          testID: `person-role-${role}`,
        }))}
      />
      <ReasonSheet
        visible={pending !== null}
        onClose={() => setPending(null)}
        title={
          pending?.kind === "role"
            ? `Make ${user.name} ${A_ROLE[pending.role]}?`
            : pending?.kind === "status" && pending.status === "suspended"
              ? `Suspend ${user.name}?`
              : `Let ${user.name} sign in again?`
        }
        description={
          pending?.kind === "status" && pending.status === "suspended"
            ? "They're signed out on every device and can't sign in until you allow it again."
            : undefined
        }
        confirmLabel={
          pending?.kind === "status"
            ? pending.status === "suspended"
              ? "Suspend"
              : "Allow"
            : "Change role"
        }
        destructive={pending?.kind === "status" && pending.status === "suspended"}
        onConfirm={apply}
        testID="person-reason"
      />
    </Screen>
  );
}
