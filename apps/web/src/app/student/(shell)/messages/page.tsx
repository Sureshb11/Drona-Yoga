import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { GroupInbox } from "@/components/groups/group-inbox";

export const metadata: Metadata = { title: "Group communication" };

export default function StudentMessagesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Groups"
        description="Stay in touch with your teachers and fellow students in each batch."
      />
      <GroupInbox hrefBase="/student/messages" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
