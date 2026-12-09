import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { MaterialFilter, parseKind } from "@/components/domain/material-filter";
import { MaterialList } from "@/components/domain/material-list";
import { getPersona, listMaterials, listStudentBatches } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Learning materials" };

export default async function StudentMaterialsPage({
  searchParams,
}: PageProps<"/student/materials">) {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const kind = parseKind((await searchParams).kind);
  const viewer = getPersona("student");
  const batches = await listStudentBatches(viewer.id);
  const materials = await listMaterials(batches.map((b) => b.batch.id));
  const counts = materials.reduce<Record<string, number>>(
    (acc, m) => ({ ...acc, [m.kind]: (acc[m.kind] ?? 0) + 1 }),
    {},
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Learning materials"
        description="Sequences, breathing guides and notes shared by your instructors."
      />
      <MaterialFilter basePath="/student/materials" active={kind} counts={counts} />
      <MaterialList
        materials={kind ? materials.filter((m) => m.kind === kind) : materials}
        showBatch
        emptyDescription="Materials your instructors share will appear here."
      />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
