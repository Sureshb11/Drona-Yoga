import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { PersonDetail } from "@/features/manage/people/person-detail";

export default function PersonScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  return (
    <AdminOnly permission="users.manage">
      <PersonDetail userId={userId} />
    </AdminOnly>
  );
}
