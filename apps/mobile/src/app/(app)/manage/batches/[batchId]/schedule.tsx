import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { ScheduleForm } from "@/features/manage/batches/schedule-form";

export default function ManageScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return (
    <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
      <ScheduleForm batchId={batchId} />
    </AdminOnly>
  );
}
