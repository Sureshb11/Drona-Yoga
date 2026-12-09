import { AdminOnly } from "@/features/manage/admin-only";
import { BatchForm } from "@/features/manage/batches/batch-form";

export default function NewBatchScreen() {
  return (
    <AdminOnly permission="batches.manage">
      <BatchForm />
    </AdminOnly>
  );
}
