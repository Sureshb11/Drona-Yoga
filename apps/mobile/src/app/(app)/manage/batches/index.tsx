import { AdminOnly } from "@/features/manage/admin-only";
import { ManageBatchList } from "@/features/manage/batches/batch-list";

export default function ManageBatchesScreen() {
  return (
    <AdminOnly permission="batches.manage">
      <ManageBatchList />
    </AdminOnly>
  );
}
