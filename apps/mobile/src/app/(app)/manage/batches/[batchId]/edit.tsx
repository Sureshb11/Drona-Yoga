import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ErrorState, LoadingState } from "@/components/ui";
import { AdminOnly } from "@/features/manage/admin-only";
import { BatchForm } from "@/features/manage/batches/batch-form";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/use-api-query";

function EditBatch({ batchId }: { batchId: string }) {
  const { data, error, reload } = useApiQuery(
    useCallback(() => api.batches.get(batchId), [batchId]),
  );
  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading batch" />;
  return <BatchForm batch={data} />;
}

export default function EditBatchScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return (
    <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
      <EditBatch batchId={batchId} />
    </AdminOnly>
  );
}
