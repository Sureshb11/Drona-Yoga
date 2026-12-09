import type { Metadata } from "next";
import { GroupChat } from "@/components/groups/group-chat";

export const metadata: Metadata = { title: "Group conversation" };

export default async function StudentGroupPage({
  params,
}: PageProps<"/student/messages/[batchId]">) {
  const { batchId } = await params;
  return <GroupChat batchId={batchId} backHref={"/student/messages"} />;
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
