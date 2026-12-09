import { AdminOnly } from "@/features/manage/admin-only";
import { CatalogView } from "@/features/manage/catalog/catalog-view";

export default function CatalogScreen() {
  return (
    <AdminOnly permission="plans.manage">
      <CatalogView />
    </AdminOnly>
  );
}
