import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { BatchManage } from "@/features/manage/batches/batch-manage";

export default function ManageScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return (
    <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
      <BatchManage batchId={batchId} />
    </AdminOnly>
  );
}
