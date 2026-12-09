import { AdminOnly } from "@/features/manage/admin-only";
import { InviteForm } from "@/features/manage/people/invite-form";

export default function InviteScreen() {
  return (
    <AdminOnly permission="users.manage">
      <InviteForm />
    </AdminOnly>
  );
}
