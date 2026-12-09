import type { Metadata } from "next";
import { CatalogManager } from "@/components/billing/admin/catalog-manager";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Add-ons" };

export default function AdminAddonsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Add-ons"
        description="Optional extras on top of a plan (Interactive, Premium, recordings, coaching). Each ends with the student's plan; bought alone it is pro-rated."
      />
      <CatalogManager kind="addon" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
