import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { ClassAttendance } from "@/features/manage/classes/class-attendance";

export default function ManageScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  return (
    <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
      <ClassAttendance classId={classId} />
    </AdminOnly>
  );
}
