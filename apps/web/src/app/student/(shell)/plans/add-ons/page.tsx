import type { Metadata } from "next";
import { AddonShop } from "@/components/billing/addon-shop";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Add-ons" };

export default function StudentAddonsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Add-ons"
        description="Extras for your current plan: live interaction, premium sessions, recordings and coaching."
      />
      <AddonShop />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
