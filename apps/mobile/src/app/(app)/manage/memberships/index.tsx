import { AdminOnly } from "@/features/manage/admin-only";
import { MembershipList } from "@/features/manage/memberships/membership-list";

export default function MembershipsScreen() {
  return (
    <AdminOnly permission="subscriptions.manage">
      <MembershipList />
    </AdminOnly>
  );
}
