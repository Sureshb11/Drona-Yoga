import type { Metadata } from "next";
import { UsersAdmin } from "@/components/admin/users-admin";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Users"
        description="Every account on the platform. Invite instructors, make someone an instructor or admin, or suspend an account. Students register themselves; changes are audit logged."
      />
      <UsersAdmin />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
