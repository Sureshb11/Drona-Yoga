import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { PlannedAction } from "@/components/common/planned-action";
import { MaterialFilter, parseKind } from "@/components/domain/material-filter";
import { MaterialList } from "@/components/domain/material-list";
import { getPersona, listInstructorBatches, listMaterials } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Learning materials" };

export default async function InstructorMaterialsPage({
  searchParams,
}: PageProps<"/instructor/materials">) {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const kind = parseKind((await searchParams).kind);
  const viewer = getPersona("instructor");
  const batches = await listInstructorBatches(viewer.id);
  const materials = await listMaterials(batches.map((b) => b.batch.id));
  const counts = materials.reduce<Record<string, number>>(
    (acc, m) => ({ ...acc, [m.kind]: (acc[m.kind] ?? 0) + 1 }),
    {},
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Learning materials"
        description="Files and links shared with your batches."
        actions={
          <PlannedAction feature="communication">
            <Upload aria-hidden="true" />
            Upload material
          </PlannedAction>
        }
      />
      <MaterialFilter basePath="/instructor/materials" active={kind} counts={counts} />
      <MaterialList
        materials={kind ? materials.filter((m) => m.kind === kind) : materials}
        showBatch
        emptyDescription="Upload sequences, notes or recordings for your students."
      />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
