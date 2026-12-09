import { AdminOnly } from "@/features/manage/admin-only";
import { ReportsView } from "@/features/manage/insight/reports-view";

export default function ReportsScreen() {
  return (
    <AdminOnly permission="reports.read">
      <ReportsView />
    </AdminOnly>
  );
}
