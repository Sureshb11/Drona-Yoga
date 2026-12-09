import { AdminOnly } from "@/features/manage/admin-only";
import { GrantForm } from "@/features/manage/memberships/grant-form";

export default function GrantScreen() {
  return (
    <AdminOnly permission="subscriptions.manage">
      <GrantForm />
    </AdminOnly>
  );
}
