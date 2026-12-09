import type { Metadata } from "next";
import { BatchManager } from "@/components/batches/batch-manager";

export const metadata: Metadata = { title: "Batch details" };

export default async function StudentBatchPage({
  params,
}: PageProps<"/student/batches/[batchId]">) {
  const { batchId } = await params;
  return (
    <BatchManager
      batchId={batchId}
      backHref="/student/batches"
      groupHref={`/student/messages/${batchId}`}
    />
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
