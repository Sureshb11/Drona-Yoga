import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { GroupInbox } from "@/components/groups/group-inbox";

export const metadata: Metadata = { title: "Group communication" };

export default function InstructorMessagesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Groups"
        description="Talk with the students in your batches, share files and post announcements."
      />
      <GroupInbox hrefBase="/instructor/messages" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
