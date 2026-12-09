import type { Metadata } from "next";
import { CatalogManager } from "@/components/billing/admin/catalog-manager";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Membership plans" };

export default function AdminPlansPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Membership plans"
        description="Base plans students buy: Monthly, Quarterly, Half-yearly, Annual or your own terms. Price changes apply to new purchases only."
      />
      <CatalogManager kind="plan" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
