import type { Metadata } from "next";
import { BatchManager } from "@/components/batches/batch-manager";

export const metadata: Metadata = { title: "Batch details" };

export default async function InstructorBatchPage({
  params,
}: PageProps<"/instructor/batches/[batchId]">) {
  const { batchId } = await params;
  return (
    <BatchManager
      batchId={batchId}
      backHref="/instructor/batches"
      groupHref={`/instructor/messages/${batchId}`}
    />
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
