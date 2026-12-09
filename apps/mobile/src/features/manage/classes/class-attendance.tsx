import type { AttendanceStatus, ClassAttendanceEntry } from "@repo/contracts";
import { useCallback, useState } from "react";
import { View } from "react-native";
import {
  ActionSheet,
  AppText,
  ErrorState,
  ListGroup,
  ListRow,
  LoadingState,
  Notice,
  ReasonSheet,
  Screen,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useApiQuery } from "@/lib/use-api-query";

const LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  partial: "Partly",
  absent: "Absent",
  excused: "Excused",
};

/**
 * Who came to a class, as recorded from the live room, and corrections with a reason (kept in
 * the audit log; later recalculations keep them).
 */
export function ClassAttendance({ classId }: { classId: string }) {
  const { data, error, reload, setData } = useApiQuery(
    useCallback(() => api.classes.attendance(classId), [classId]),
  );
  const [entry, setEntry] = useState<ClassAttendanceEntry | null>(null);
  const [status, setStatus] = useState<AttendanceStatus | null>(null);
  // The action sheet closes itself before running an action, so the choice outlives it.
  const [choosing, setChoosing] = useState(false);

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading attendance" />;

  return (
    <Screen>
      {data.final ? (
        <AppText tone="muted">
          Present means in class for at least {data.thresholdPercent}% of{" "}
          {formatDuration(data.scheduledSeconds)}. Tap a student to correct their record.
        </AppText>
      ) : (
        <Notice tone="info" title="Attendance is recorded when the class ends." />
      )}
      <ListGroup title={`Students (${data.entries.length})`}>
        {data.entries.map((e) => (
          <ListRow
            key={e.student.id}
            icon={e.corrected ? "create-outline" : "person-outline"}
            label={e.student.name}
            value={`${e.status ? LABEL[e.status] : e.inRoom ? "In class" : "—"} · ${formatDuration(e.connectedSeconds)}`}
            onPress={
              data.final
                ? () => {
                    setEntry(e);
                    setChoosing(true);
                  }
                : undefined
            }
            testID={`attendance-${e.student.id}`}
          />
        ))}
      </ListGroup>
      <View />
      <ActionSheet
        visible={choosing}
        onClose={() => setChoosing(false)}
        title={entry ? `Correct ${entry.student.name}` : undefined}
        description={
          entry?.correctionReason ? `Last correction: ${entry.correctionReason}` : undefined
        }
        actions={(["present", "partial", "absent", "excused"] as const)
          .filter((s) => s !== entry?.status)
          .map((s) => ({ label: `Mark ${LABEL[s].toLowerCase()}`, onPress: () => setStatus(s) }))}
      />
      <ReasonSheet
        visible={entry !== null && status !== null}
        onClose={() => {
          setStatus(null);
          setEntry(null);
        }}
        title={entry && status ? `Mark ${entry.student.name} ${LABEL[status].toLowerCase()}?` : ""}
        confirmLabel="Save correction"
        onConfirm={async (reason) => {
          if (!entry || !status) return;
          const updated = await api.classes.correctAttendance(classId, entry.student.id, {
            status,
            reason,
          });
          setData((d) =>
            d
              ? {
                  ...d,
                  entries: d.entries.map((x) =>
                    x.student.id === updated.student.id ? updated : x,
                  ),
                }
              : d,
          );
        }}
        testID="attendance-reason"
      />
    </Screen>
  );
}
