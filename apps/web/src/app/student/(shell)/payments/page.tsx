import type { Metadata } from "next";
import { PaymentHistory } from "@/components/billing/payment-history";
import { PageHeader } from "@/components/common/page-header";

export const metadata: Metadata = { title: "Payment history" };

export default function StudentPaymentsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Payment history"
        description="Every payment and its status. Open a payment for its receipt."
      />
      <PaymentHistory />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
