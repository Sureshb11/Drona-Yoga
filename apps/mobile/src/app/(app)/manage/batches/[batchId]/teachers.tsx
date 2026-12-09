import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { TeachersForm } from "@/features/manage/batches/teachers-form";

export default function ManageScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return (
    <AdminOnly permission={"batches.manage"}>
      <TeachersForm batchId={batchId} />
    </AdminOnly>
  );
}
