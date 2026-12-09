import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { AddStudent } from "@/features/manage/batches/add-student";

export default function ManageScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return (
    <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
      <AddStudent batchId={batchId} />
    </AdminOnly>
  );
}
