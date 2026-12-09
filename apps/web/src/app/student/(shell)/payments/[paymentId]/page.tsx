import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentStatusView } from "@/components/billing/payment-status";

export const metadata: Metadata = { title: "Payment" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudentPaymentPage({
  params,
}: PageProps<"/student/payments/[paymentId]">) {
  const { paymentId } = await params;
  if (!UUID.test(paymentId)) notFound();
  return <PaymentStatusView paymentId={paymentId} />;
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
