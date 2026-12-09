import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { AuditLog } from "@/features/manage/insight/audit-log";

export default function AuditScreen() {
  const { entityType, entityId } = useLocalSearchParams<{
    entityType?: string;
    entityId?: string;
  }>();
  return (
    <AdminOnly permission="audit_logs.read">
      <AuditLog entityType={entityType} entityId={entityId} />
    </AdminOnly>
  );
}
