import { AdminOnly } from "@/features/manage/admin-only";
import { PeopleList } from "@/features/manage/people/people-list";

export default function PeopleScreen() {
  return (
    <AdminOnly permission="users.manage">
      <PeopleList />
    </AdminOnly>
  );
}
