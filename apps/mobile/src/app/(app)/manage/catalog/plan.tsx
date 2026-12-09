import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { PlanEditor } from "@/features/manage/catalog/plan-form";

export default function PlanScreen() {
  const { planId } = useLocalSearchParams<{ planId?: string }>();
  return (
    <AdminOnly permission="plans.manage">
      <PlanEditor planId={planId} />
    </AdminOnly>
  );
}
