import type { Metadata } from "next";
import { BatchDirectory } from "@/components/batches/batch-directory";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Batches" };

export default function StudentBatchesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="My batches" description="The batches you are enrolled in." />
      <BatchDirectory hrefBase="/student/batches" canCreate={false} />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
