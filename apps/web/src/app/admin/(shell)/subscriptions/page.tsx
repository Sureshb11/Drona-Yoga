import type { Metadata } from "next";
import { SubscriptionsAdmin } from "@/components/billing/admin/subscriptions-admin";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Subscriptions" };

export default function AdminSubscriptionsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Subscriptions"
        description="Plan and add-on periods. Paid access starts only after a verified payment; extensions and complimentary grants are audit logged."
      />
      <SubscriptionsAdmin />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
