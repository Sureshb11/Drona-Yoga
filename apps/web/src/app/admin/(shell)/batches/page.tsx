import type { Metadata } from "next";
import { BatchDirectory } from "@/components/batches/batch-directory";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Batches" };

export default function AdminBatchesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Batches"
        description="Every batch, its instructors, schedule and capacity."
      />
      <BatchDirectory hrefBase="/admin/batches" canCreate={true} />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
