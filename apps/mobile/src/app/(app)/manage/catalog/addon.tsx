import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { AddonEditor } from "@/features/manage/catalog/addon-form";

export default function AddonScreen() {
  const { addonId } = useLocalSearchParams<{ addonId?: string }>();
  return (
    <AdminOnly permission="plans.manage">
      <AddonEditor addonId={addonId} />
    </AdminOnly>
  );
}
