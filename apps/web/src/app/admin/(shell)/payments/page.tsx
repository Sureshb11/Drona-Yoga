import type { Metadata } from "next";
import { PaymentsAdmin } from "@/components/billing/admin/payments-admin";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Payments" };

export default async function AdminPaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  const review = (await searchParams).review === "1";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Payments"
        description="Razorpay payments and their verified status. Refunds are made in the Razorpay dashboard and recorded here from its webhook."
      />
      <PaymentsAdmin initialReview={review} />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
