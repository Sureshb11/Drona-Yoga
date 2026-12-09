import type { Metadata } from "next";
import { GroupChat } from "@/components/groups/group-chat";

export const metadata: Metadata = { title: "Group conversation" };

export default async function AdminGroupPage({
  params,
}: PageProps<"/admin/batches/[batchId]/group">) {
  const { batchId } = await params;
  return <GroupChat batchId={batchId} backHref={`/admin/batches/${batchId}`} />;
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
